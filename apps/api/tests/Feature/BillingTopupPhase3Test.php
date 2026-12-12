<?php

namespace Tests\Feature;

use App\Models\Tenant;
use App\Models\TenantUser;
use App\Models\Role;
use App\Models\User;
use App\Services\Billing\BillingGatewayService;
use App\Services\Billing\BillingInvoiceService;
use App\Services\Billing\BillingManualTopupService;
use App\Services\Billing\BillingMethodSettingsService;
use App\Services\Billing\BillingMoneyCalculator;
use App\Services\Billing\BillingRuntimeSettingService;
use App\Services\Billing\BillingVoucherService;
use App\Services\Billing\BillingWalletService;
use App\Console\Commands\ProcessOverdueBillingInvoicesCommand;
use App\Services\Billing\Gateways\PaymentGateway;
use App\Services\Billing\BunnyRawSnapshotWriter;
use App\Services\Bunny\DTO\BunnyApiResponse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

class BillingTopupPhase3Test extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
    }

    public function test_manual_topup_is_pending_then_approves_actual_amount_once_and_issues_private_receipt(): void
    {
        $tenant = Tenant::factory()->create(['currency' => 'EGP']); $user = User::factory()->create();
        $service = app(BillingManualTopupService::class);
        $request = $service->submit($tenant, $user, $this->manualData('claim-50', '50.00'), UploadedFile::fake()->createWithContent('receipt.pdf', 'proof one'));
        $this->assertSame('pending', $request->status);
        $this->assertDatabaseCount('billing_wallet_transactions', 0);
        $approved = $service->review($request->id, $user, 'approve', '47.25', null);
        $retried = $service->review($request->id, $user, 'approve', '47.25', null);
        $this->assertSame('47.25', $approved['wallet']->balance);
        $this->assertTrue($retried['already_applied']);
        $this->assertSame(1, DB::table('billing_wallet_transactions')->where('type', 'topup')->count());
        $receipt = DB::table('billing_credit_receipts')->where('tenant_id', $tenant->id)->first();
        $this->assertSame('manual', $receipt->method);
        $this->assertSame(1, DB::table('billing_topup_requests')->where('status', 'approved')->count());
    }

    public function test_manual_rejection_duplicate_transaction_and_duplicate_receipt_hash_never_credit(): void
    {
        $tenant = Tenant::factory()->create(['currency' => 'EGP']); $user = User::factory()->create();
        $service = app(BillingManualTopupService::class);
        $file = UploadedFile::fake()->createWithContent('receipt.pdf', 'same receipt');
        $request = $service->submit($tenant, $user, $this->manualData('transfer-1', '10.00'), $file);
        try { $service->submit($tenant, $user, $this->manualData('transfer-1', '10.00'), UploadedFile::fake()->createWithContent('other.pdf', 'different')); $this->fail('Duplicate method transaction number must fail.'); }
        catch (ValidationException $exception) { $this->assertArrayHasKey('transaction_number', $exception->errors()); }
        try { $service->submit($tenant, $user, $this->manualData('transfer-2', '10.00'), $file); $this->fail('Reused receipt hash must fail.'); }
        catch (ValidationException $exception) { $this->assertArrayHasKey('receipt', $exception->errors()); }
        $service->review($request->id, $user, 'reject', null, 'Transfer not received');
        $this->assertSame('0.00', bcadd((string) DB::table('billing_wallets')->where('tenant_id', $tenant->id)->value('balance'), '0', 2));
        $this->assertSame('rejected', DB::table('billing_topup_requests')->where('id', $request->id)->value('status'));
    }

    public function test_manual_package_credits_only_on_approval_and_bonus_is_a_separate_ledger_line(): void
    {
        $tenant = Tenant::factory()->create(['currency' => 'EGP']); $user = User::factory()->create();
        $packageId = DB::table('billing_topup_packages')->insertGetId(['name' => 'Starter', 'currency' => 'EGP', 'price' => '100.00', 'credit_amount' => '100.00', 'bonus_amount' => '10.00', 'active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $data = $this->manualData('package-transfer', '100.00') + ['package_id' => $packageId];
        $service = app(BillingManualTopupService::class);
        $request = $service->submit($tenant, $user, $data, UploadedFile::fake()->createWithContent('receipt.pdf', 'package proof'));
        $this->assertSame('0.00', app(BillingWalletService::class)->wallet($tenant)->balance);
        $service->review($request->id, $user, 'approve', '100.00', null);
        $entries = DB::table('billing_wallet_transactions')->where('tenant_id', $tenant->id)->orderBy('id')->get();
        $this->assertSame(['100.00', '10.00'], $entries->map(fn ($entry) => bcadd((string) $entry->amount, '0', 2))->all());
        $this->assertSame(2, DB::table('billing_credit_receipts')->where('tenant_id', $tenant->id)->count());
    }

    public function test_vouchers_are_hashed_single_use_currency_scoped_and_attempts_are_logged(): void
    {
        $tenant = Tenant::factory()->create(['currency' => 'EGP']); $user = User::factory()->create();
        $service = app(BillingVoucherService::class);
        $batch = $service->generateBatch(['label' => 'Spring', 'value' => '25.00', 'currency' => 'EGP', 'codes' => [true]], $user);
        $code = $batch['codes'][0];
        $this->assertDatabaseHas('billing_vouchers', ['code_hash' => hash('sha256', $code)]);
        $this->assertDatabaseMissing('billing_vouchers', ['code_hash' => $code]);
        $service->redeem($tenant, $user, $code, '127.0.0.1');
        $this->assertSame('25.00', app(BillingWalletService::class)->wallet($tenant)->balance);
        try { $service->redeem($tenant, $user, $code, '127.0.0.1'); $this->fail('A voucher can only be redeemed once.'); }
        catch (ValidationException) { $this->assertSame(2, DB::table('billing_voucher_attempts')->count()); }
        $this->assertDatabaseCount('billing_voucher_redemptions', 1);
        $this->assertDatabaseHas('billing_credit_receipts', ['tenant_id' => $tenant->id, 'method' => 'voucher']);
    }

    public function test_voucher_expiry_tenant_restriction_revocation_and_lockout_are_enforced(): void
    {
        $tenant = Tenant::factory()->create(['currency' => 'EGP']); $other = Tenant::factory()->create(['currency' => 'EGP']); $user = User::factory()->create();
        $vouchers = app(BillingVoucherService::class);
        $expired = $vouchers->generateBatch(['label'=>'Expired','value'=>'5.00','currency'=>'EGP','expires_at'=>now()->subDay(),'codes'=>[true]],$user)['codes'][0];
        try { $vouchers->redeem($tenant,$user,$expired,'10.0.0.1'); $this->fail('Expired voucher must fail.'); } catch (ValidationException) {}
        $restricted = $vouchers->generateBatch(['label'=>'Restricted','value'=>'5.00','currency'=>'EGP','tenant_id'=>$tenant->id,'codes'=>[true]],$user)['codes'][0];
        try { $vouchers->redeem($other,$user,$restricted,'10.0.0.2'); $this->fail('Wrong tenant must fail.'); } catch (ValidationException) {}
        $batch = $vouchers->generateBatch(['label'=>'Revoked','value'=>'5.00','currency'=>'EGP','codes'=>[true]],$user);
        DB::table('billing_voucher_batches')->where('id',$batch['batch_id'])->update(['revoked_at'=>now()]);
        try { $vouchers->redeem($tenant,$user,$batch['codes'][0],'10.0.0.3'); $this->fail('Revoked voucher must fail.'); } catch (ValidationException) {}
        $lockoutTenant = Tenant::factory()->create(['currency'=>'EGP']);
        for ($i=0;$i<10;$i++) { try { $vouchers->redeem($lockoutTenant,$user,'bad-'.$i,'10.0.0.4'); } catch (ValidationException) {} }
        $before = DB::table('billing_voucher_attempts')->count();
        try { $vouchers->redeem($lockoutTenant,$user,'another-bad','10.0.0.4'); $this->fail('Repeated failures must lock out.'); } catch (ValidationException) {}
        $this->assertSame($before, DB::table('billing_voucher_attempts')->count());
        $this->assertSame(10, DB::table('billing_voucher_attempts')->where('tenant_id',$lockoutTenant->id)->where('succeeded',false)->count());
    }

    public function test_gateway_fee_pass_through_math_signature_amount_and_replay_are_idempotent(): void
    {
        $tenant = Tenant::factory()->create(['currency'=>'EGP']); $user=User::factory()->create();
        DB::table('billing_method_settings')->insert(['tenant_id'=>$tenant->id,'tenant_scope_id'=>$tenant->id,'method'=>'gateway','enabled'=>true,'updated_by'=>$user->id,'created_at'=>now(),'updated_at'=>now()]);
        DB::table('billing_gateway_fee_settings')->insert(['tenant_scope_id'=>0,'fee_enabled'=>true,'fee_percent'=>'2.5000','fee_fixed'=>'1.00','created_at'=>now(),'updated_at'=>now()]);
        config(['services.billing_paymob'=>['enabled'=>true,'environment'=>'test','api_key'=>'sandbox','hmac_secret'=>'secret','integration_id'=>42,'iframe_id'=>3,'fee_percent'=>'0','fee_fixed'=>'0.00']]);
        $gateway=\Mockery::mock(PaymentGateway::class);
        $gateway->shouldReceive('name')->andReturn('paymob');
        $gateway->shouldReceive('checkout')->once()->andReturn(['provider_order_id'=>'order-abc','checkout_url'=>'https://sandbox.invalid/pay']);
        $gateway->shouldReceive('verify')->times(4)->andReturnTrue();
        $service=new BillingGatewayService(app(BillingMethodSettingsService::class),app(BillingMoneyCalculator::class),$gateway);
        $payment=$service->create($tenant,'100.00','EGP',['first_name'=>'Tenant','last_name'=>'Admin','email'=>$user->email,'phone'=>'','country'=>'EG'],'https://platform.test');
        $this->assertSame('3.50',bcadd((string)$payment->fee_amount,'0',2));
        $this->assertSame('103.50',bcadd((string)$payment->charged_amount,'0',2));
        $payload=['id'=>'txn-123','amount_cents'=>10350,'currency'=>'EGP','integration_id'=>42,'order'=>['id'=>'order-abc'],'success'=>true,'pending'=>false,'error_occured'=>false];
        $outOfOrderFailure=$payload; $outOfOrderFailure['success']=false; $outOfOrderFailure['error_occured']=true;
        $failureResult=$service->webhook($outOfOrderFailure,'valid-hmac');
        $this->assertTrue($failureResult['accepted']);
        $this->assertSame(0,DB::table('billing_wallet_transactions')->where('tenant_id',$tenant->id)->count());
        $first=$service->webhook($payload,'valid-hmac'); $retry=$service->webhook($payload,'valid-hmac');
        $this->assertTrue($first['accepted']); $this->assertTrue($first['credited']); $this->assertTrue($retry['accepted']); $this->assertFalse($retry['credited']);
        $this->assertSame('100.00',app(BillingWalletService::class)->wallet($tenant)->balance);
        $this->assertSame(3,DB::table('billing_gateway_webhooks')->count());
        $bad=$payload; $bad['id']='txn-bad'; $bad['amount_cents']=10100;
        $service->webhook($bad,'valid-hmac');
        $this->assertSame(1,DB::table('billing_wallet_transactions')->where('tenant_id',$tenant->id)->count());
    }

    public function test_gateway_rejects_invalid_signature_without_credit_and_logs_encrypted_payload(): void
    {
        $tenant = Tenant::factory()->create(['currency' => 'EGP']); $user = User::factory()->create();
        DB::table('billing_method_settings')->insert(['tenant_id'=>$tenant->id,'tenant_scope_id'=>$tenant->id,'method'=>'gateway','enabled'=>true,'created_at'=>now(),'updated_at'=>now()]);
        config(['services.billing_paymob'=>['enabled'=>true,'environment'=>'test','api_key'=>'sandbox','hmac_secret'=>'secret','integration_id'=>42,'iframe_id'=>3,'fee_percent'=>'0','fee_fixed'=>'0.00','fee_enabled'=>false]]);
        $gateway = \Mockery::mock(PaymentGateway::class);
        $gateway->shouldReceive('name')->andReturn('paymob');
        $gateway->shouldReceive('checkout')->once()->andReturn(['provider_order_id'=>'order-invalid','checkout_url'=>'https://sandbox.invalid/pay']);
        $gateway->shouldReceive('verify')->once()->andReturnFalse();
        $service = new BillingGatewayService(app(BillingMethodSettingsService::class), app(BillingMoneyCalculator::class), $gateway);
        $payment = $service->create($tenant, '20.00', 'EGP', ['first_name'=>'A','last_name'=>'B','email'=>$user->email,'phone'=>'','country'=>'EG'], 'https://platform.test');
        $result = $service->webhook(['id'=>'tx-invalid','merchant_order_id'=>$payment->reference,'order'=>['id'=>'order-invalid'],'amount_cents'=>2000,'currency'=>'EGP','integration_id'=>42,'success'=>true], 'bad-signature');
        $this->assertFalse($result['accepted']);
        $this->assertSame(0, DB::table('billing_wallet_transactions')->where('tenant_id',$tenant->id)->count());
        $stored = DB::table('billing_gateway_webhooks')->first();
        $this->assertFalse((bool)$stored->signature_valid);
        $this->assertStringNotContainsString('tx-invalid', $stored->payload_encrypted);
    }

    public function test_currency_mismatch_is_rejected_and_receipt_files_remain_on_private_disk(): void
    {
        $tenant = Tenant::factory()->create(['currency'=>'EGP']); $actor=User::factory()->create();
        try { app(BillingWalletService::class)->credit($tenant,'10.00','USD','topup','wrong-currency','WRONG-CURRENCY','Currency mismatch test.',$actor); $this->fail('Cross-currency credit must be rejected.'); }
        catch (ValidationException $exception) { $this->assertArrayHasKey('currency',$exception->errors()); }
        try { app(BillingManualTopupService::class)->submit($tenant,$actor,array_merge($this->manualData('wrong-currency-manual','10.00'),['currency'=>'USD']),UploadedFile::fake()->createWithContent('wrong.pdf','wrong currency')); $this->fail('Manual requests cannot change currency.'); }
        catch (ValidationException $exception) { $this->assertArrayHasKey('currency',$exception->errors()); }
        $usdVoucher=app(BillingVoucherService::class)->generateBatch(['label'=>'Wrong currency','value'=>'10.00','currency'=>'USD','codes'=>[true]],$actor)['codes'][0];
        try { app(BillingVoucherService::class)->redeem($tenant,$actor,$usdVoucher,'192.0.2.20'); $this->fail('A voucher in another currency must be rejected.'); }
        catch (ValidationException) { $this->assertSame('0.00',bcadd((string)DB::table('billing_wallets')->where('tenant_id',$tenant->id)->value('balance'),'0',2)); }
        $topups=app(BillingManualTopupService::class);
        $request=$topups->submit($tenant,$actor,$this->manualData('private-proof','15.00'),UploadedFile::fake()->createWithContent('private.pdf','private receipt'));
        $topups->review($request->id,$actor,'approve','15.00',null);
        $path=DB::table('billing_topup_requests')->where('id',$request->id)->value('receipt_path');
        $this->assertTrue(Storage::disk('local')->exists($path));
        $this->assertFalse(Storage::disk('public')->exists($path));
        $receipt=DB::table('billing_credit_receipts')->first();
        $this->assertSame('TR-'.now('UTC')->format('Y').'-00000001',$receipt->receipt_number);
    }

    public function test_method_switch_can_override_global_defaults_per_tenant_and_is_audited(): void
    {
        $tenant=Tenant::factory()->create(); $actor=User::factory()->create(); $settings=app(BillingMethodSettingsService::class);
        $this->assertTrue($settings->enabled('manual',$tenant->id));
        $settings->set('manual',false,null,$actor->id);
        $this->assertFalse($settings->enabled('manual',$tenant->id));
        $settings->set('manual',true,$tenant->id,$actor->id);
        $this->assertTrue($settings->enabled('manual',$tenant->id));
        $this->assertFalse($settings->enabled('manual',Tenant::factory()->create()->id));
        $this->assertSame(2,DB::table('billing_payment_audits')->where('action','method_setting_changed')->count());
    }

    public function test_overdue_invoices_apply_configured_restriction_and_remove_it_after_payment(): void
    {
        $tenant=Tenant::factory()->create();
        DB::table('billing_postpaid_settings')->insert(['tenant_id'=>$tenant->id,'trusted'=>true,'credit_limit'=>'100.00','grace_days'=>0,'restriction_policy'=>'pause_playback','created_at'=>now(),'updated_at'=>now()]);
        $invoiceId=DB::table('billing_invoices')->insertGetId(['tenant_id'=>$tenant->id,'number'=>'INV-OVERDUE-1','billing_period'=>'2026-10','currency'=>'EGP','total'=>'75.00','paid_amount'=>'0.00','status'=>'open','due_at'=>now()->subDay(),'created_at'=>now(),'updated_at'=>now()]);
        app(ProcessOverdueBillingInvoicesCommand::class)->handle();
        $this->assertSame('overdue',DB::table('billing_invoices')->where('id',$invoiceId)->value('status'));
        $this->assertSame('pause_playback',data_get($tenant->fresh()->settings_json,'billing.overdue_restriction'));
        $this->assertDatabaseHas('billing_alerts',['tenant_id'=>$tenant->id,'alert_type'=>'postpaid_invoice_overdue']);
        $this->assertDatabaseHas('billing_overdue_events',['invoice_id'=>$invoiceId]);
        DB::table('billing_invoices')->where('id',$invoiceId)->update(['status'=>'paid','paid_amount'=>'75.00']);
        app(ProcessOverdueBillingInvoicesCommand::class)->handle();
        $this->assertNull(data_get($tenant->fresh()->settings_json,'billing.overdue_restriction'));
        $this->assertNotNull(DB::table('billing_alerts')->where('tenant_id',$tenant->id)->where('alert_type','postpaid_invoice_overdue')->value('resolved_at'));
    }

    public function test_tenant_topup_routes_and_signed_receipts_never_expose_another_tenants_records(): void
    {
        $first=Tenant::factory()->create(['currency'=>'EGP']); $second=Tenant::factory()->create(['currency'=>'EGP']);
        $firstUser=User::factory()->create(); $secondUser=User::factory()->create();
        foreach ([[$first,$firstUser],[$second,$secondUser]] as [$tenant,$user]) {
            $membership=TenantUser::factory()->create(['tenant_id'=>$tenant->id,'user_id'=>$user->id]);
            $role=Role::factory()->create(['tenant_id'=>$tenant->id,'slug'=>'tenant_admin']);
            $membership->roles()->attach($role->id,['tenant_id'=>$tenant->id]);
        }
        $request=app(BillingManualTopupService::class)->submit($second,$secondUser,$this->manualData('private-tenant-transfer','20.00'),UploadedFile::fake()->createWithContent('tenant-b.pdf','tenant b receipt'));
        app(BillingManualTopupService::class)->review($request->id,$secondUser,'approve','20.00',null);
        DB::table('billing_invoices')->insert(['tenant_id'=>$second->id,'number'=>'INV-PRIVATE-1','billing_period'=>'2026-09','currency'=>'EGP','total'=>'30.00','paid_amount'=>'0.00','status'=>'open','due_at'=>now()->addDays(10),'created_at'=>now(),'updated_at'=>now()]);
        $receipt=DB::table('billing_credit_receipts')->where('tenant_id',$second->id)->first();
        $signed=URL::temporarySignedRoute('billing.receipt',now()->addMinutes(10),['receipt'=>$receipt->id]);
        $path=parse_url($signed,PHP_URL_PATH).'?'.parse_url($signed,PHP_URL_QUERY);

        $this->actingAs($firstUser)->withHeaders(['X-Tenant-ID'=>(string)$first->id])->getJson('/api/v1/teacher/billing/topups')
            ->assertOk()->assertJsonCount(0,'requests')->assertJsonCount(0,'invoices')->assertJsonCount(0,'receipts');
        $this->getJson($path)->assertNotFound();
        $this->getJson('/api/platform/billing-topups')->assertForbidden();
        $download = $this->actingAs($secondUser)->withHeaders(['X-Tenant-ID'=>(string)$second->id])->get($path);
        $download->assertOk()->assertHeader('Content-Type','application/pdf');
        $this->assertStringStartsWith('%PDF-1.4', $download->streamedContent());
    }

    public function test_postpaid_invoices_are_blocked_in_shadow_and_only_include_reconciled_live_charges_with_partial_payment(): void
    {
        $tenant=Tenant::factory()->create(['currency'=>'USD']); $user=User::factory()->create(); $period=now('UTC')->subMonth()->format('Y-m');
        DB::table('billing_postpaid_settings')->insert(['tenant_id'=>$tenant->id,'trusted'=>true,'credit_limit'=>'100.00','grace_days'=>14,'restriction_policy'=>'warn','created_at'=>now(),'updated_at'=>now()]);
        DB::table('billing_method_settings')->insert(['tenant_id'=>$tenant->id,'tenant_scope_id'=>$tenant->id,'method'=>'postpaid','enabled'=>true,'updated_by'=>$user->id,'created_at'=>now(),'updated_at'=>now()]);
        $runId=DB::table('reconciliation_runs')->insertGetId(['scope'=>'daily','billing_period'=>$period,'status'=>'reconciled','tolerance'=>'0','ran_at'=>now(),'created_at'=>now(),'updated_at'=>now()]);
        $raw=app(BunnyRawSnapshotWriter::class)->store(null,'billing_summary',new BunnyApiResponse('/billing/summary',[], '[]',200));
        $wallets=app(BillingWalletService::class);
        $wallets->chargeUsage($tenant,'25.00','USD','postpaid-charge-key','POSTPAID-CHARGE',$raw->id,['billing_period'=>$period,'metric'=>'bunny_monthly_usage_amount','units'=>'10','unit_price'=>'2.5','formula'=>'units × unit price','charging_mode'=>'live','reconciliation_run_id'=>$runId]);
        DB::table('charge_previews')->insert(['tenant_id'=>$tenant->id,'billing_period'=>$period,'metric'=>'bunny_monthly_usage_amount','watermark'=>str_repeat('a',64),'units'=>'10','amount'=>'25.00','currency'=>'USD','status'=>'held','hold_reason'=>'period_not_reconciled','held_since'=>now(),'created_at'=>now(),'updated_at'=>now()]);
        $service=app(BillingInvoiceService::class);
        try { $service->generate($tenant,$period); $this->fail('Shadow mode must block invoice generation.'); }
        catch (ValidationException $exception) { $this->assertArrayHasKey('charging_mode',$exception->errors()); }
        app(BillingRuntimeSettingService::class)->put('charging_mode','live',$user->id);
        app(BillingRuntimeSettingService::class)->put('charging_mode','live',$user->id,$tenant->id);
        try { $service->generate($tenant,$period); $this->fail('Held usage must not be invoiced.'); }
        catch (ValidationException $exception) { $this->assertArrayHasKey('period',$exception->errors()); }
        DB::table('charge_previews')->where('tenant_id',$tenant->id)->update(['status'=>'charged','hold_reason'=>null]);
        $invoice=$service->generate($tenant,$period);
        $this->assertSame('25.00',bcadd((string)$invoice->total,'0',2));
        $this->assertSame(1,DB::table('billing_invoice_lines')->where('invoice_id',$invoice->id)->count());
        $manual=app(BillingManualTopupService::class);
        $request=$manual->submit($tenant,$user,array_merge($this->manualData('invoice-pay-1','10.00'),['invoice_id'=>$invoice->id,'currency'=>'USD','transferred_at'=>now()->toDateString()]),UploadedFile::fake()->createWithContent('pay.pdf','partial payment'));
        $manual->review($request->id,$user,'approve','10.00',null);
        $this->assertSame('partial',DB::table('billing_invoices')->where('id',$invoice->id)->value('status'));
        $this->assertSame('10.00',bcadd((string)DB::table('billing_invoices')->where('id',$invoice->id)->value('paid_amount'),'0',2));
    }

    private function manualData(string $transaction, string $amount): array
    {
        return ['method'=>'instapay','claimed_amount'=>$amount,'currency'=>'EGP','transaction_number'=>$transaction,'transferred_at'=>now()->toDateString()];
    }
}
