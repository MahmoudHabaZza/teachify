<?php

namespace Tests\Feature;

use App\Models\Role;
use App\Models\Tenant;
use App\Models\TenantUser;
use App\Models\User;
use App\Services\Billing\BillingWalletService;
use App\Services\Billing\BillingVoucherService;
use App\Services\Billing\BillingIntegrityService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Tests\TestCase;

class BillingPhase4Test extends TestCase
{
    use RefreshDatabase;

    public function test_usage_dashboard_is_tenant_scoped_and_reads_only_derived_snapshots(): void
    {
        [$tenant,$user]=$this->tenantAdmin('overview');
        [$other,$otherUser]=$this->tenantAdmin('other-overview');
        app(BillingWalletService::class)->credit($tenant,'125.00','EGP','topup','test-wallet-credit','TOPUP-UI','Test wallet credit.');
        $tenant->settings_json=['billing'=>['low_balance_threshold'=>'150.00','zero_balance_policy'=>'warn_only']]; $tenant->save();
        $snapshot=$this->rawSnapshot($tenant->id,'library_statistics',['viewsChart'=>[]]);
        $this->usage($tenant->id,$snapshot,'storage','library','library','3435973836','bytes','exact');
        $this->usage($tenant->id,$snapshot,'views','library','library','7','views','exact');
        $this->usage($tenant->id,$snapshot,'watch_time','library','library','900','seconds','exact');
        $this->usage($tenant->id,$snapshot,'bandwidth_statistics','library','library','2048','bytes','exact');
        $this->usage($tenant->id,$snapshot,'cost_preview','library','bunny_monthly_usage_amount','3.25','EGP','estimated');
        $this->usage($other->id,$this->rawSnapshot($other->id,'library_statistics',[]),'views','library','library','999','views','exact');
        DB::table('charge_previews')->insert(['tenant_id'=>$tenant->id,'billing_period'=>now('UTC')->format('Y-m'),'metric'=>'bunny_monthly_usage_amount','watermark'=>str_repeat('a',64),'units'=>'1','amount'=>'5.75','data_quality'=>'estimated','units_data_quality'=>'exact','amount_data_quality'=>'estimated','currency'=>'EGP','status'=>'held','hold_reason'=>'test_hold','source_snapshot_id'=>$snapshot,'calculation_inputs'=>'{}','created_at'=>now(),'updated_at'=>now()]);
        DB::table('tenant_bunny_settings')->insert(['tenant_id'=>$tenant->id,'library_id'=>'library-'.$tenant->id,'library_api_key'=>encrypt('test-only'),'enabled'=>true,'last_synced_at'=>now(),'last_sync_status'=>'success','created_at'=>now(),'updated_at'=>now()]);

        $queryCount=0; DB::listen(function () use (&$queryCount): void { $queryCount++; });
        $response=$this->actingAs($user)->withHeader('X-Tenant-ID',(string)$tenant->id)->getJson('/api/v1/teacher/billing/usage');
        $response->assertOk()->assertJsonPath('wallet.balance','125.00')->assertJsonPath('wallet_policy.low_balance',true)->assertJsonPath('wallet_policy.low_balance_threshold','150.00')->assertJsonPath('stats.views','7')->assertJsonPath('stats.under_review','5.75')->assertJsonPath('stats.storage','3435973836.00000000')->assertJsonPath('charging_mode','shadow')->assertJsonPath('stats.month_spend','3.25')->assertJsonPath('stats.month_spend_quality','estimated')->assertJsonPath('freshness.basis','UTC');
        $this->assertLessThanOrEqual(40,$queryCount,'The tenant billing overview should avoid N+1 query growth.');
        $this->assertSame(1,DB::table('billing_wallet_transactions')->where('tenant_id',$tenant->id)->count(),'The shadow dashboard must not create a charge.');
        $this->actingAs($otherUser)->withHeader('X-Tenant-ID',(string)$other->id)->getJson('/api/v1/teacher/billing/usage')->assertOk()->assertJsonPath('stats.views','999')->assertJsonPath('wallet.balance','0.00');
    }

    public function test_video_csv_and_detail_routes_are_scoped_and_reconcile_unallocated_bandwidth(): void
    {
        [$tenant,$user]=$this->tenantAdmin('video-export'); [$other,$otherUser]=$this->tenantAdmin('video-export-other');
        $snapshot=$this->rawSnapshot($tenant->id,'pull_zone_statistics',[]);
        DB::table('bunny_raw_snapshots')->insert(['tenant_id'=>$tenant->id,'scope'=>'video_list','endpoint'=>'/library/1/videos','request_params'=>'{}','payload'=>json_encode(['items'=>[['guid'=>'video-a','title'=>'Lesson Alpha','length'=>90,'storageSize'=>1000,'dateUploaded'=>'2026-12-01T00:00:00Z','status'=>2]]]),'raw_body'=>encrypt('video list'), 'payload_hash'=>hash('sha256','video-list'), 'fetched_at'=>now(),'http_status'=>200,'created_at'=>now(),'updated_at'=>now()]);
        foreach ([['bandwidth_statistics','library','library','100','bytes','exact'],['bandwidth_estimated','video','video-a','70','bytes','estimated'],['bandwidth_unallocated','unallocated','unallocated','30','bytes','estimated'],['views','video','video-a','7','views','exact'],['cost_preview','library','bunny_monthly_usage_amount','4.00','EGP','estimated']] as [$metric,$type,$subject,$value,$unit,$quality]) $this->usage($tenant->id,$snapshot,$metric,$type,$subject,$value,$unit,$quality);
        $tenantCsv=$this->actingAs($user)->withHeader('X-Tenant-ID',(string)$tenant->id)->get('/api/v1/teacher/billing/usage/videos?format=csv');
        $tenantCsv->assertOk()->assertHeader('Content-Type','text/csv; charset=UTF-8');
        $this->assertStringContainsString('Lesson Alpha',$tenantCsv->streamedContent());
        $this->assertDatabaseHas('usage_snapshots',['tenant_id'=>$tenant->id,'metric'=>'bandwidth_unallocated','value'=>'30.00000000']);
        $this->actingAs($user)->withHeader('X-Tenant-ID',(string)$tenant->id)->getJson('/api/v1/teacher/billing/usage/videos/video-a')->assertOk()->assertJsonPath('days.'.now('UTC')->toDateString().'.cost_estimated.value','4.00')->assertJsonPath('days.'.now('UTC')->toDateString().'.cost_estimated.quality','estimated');
        $this->actingAs($otherUser)->withHeader('X-Tenant-ID',(string)$other->id)->getJson('/api/v1/teacher/billing/usage/videos')->assertOk()->assertJsonCount(0,'data');
        $this->actingAs($otherUser)->withHeader('X-Tenant-ID',(string)$other->id)->getJson('/api/v1/teacher/billing/usage/videos/video-a')->assertOk()->assertJsonPath('days', []);
    }

    public function test_receipt_invoice_and_usage_statement_render_arabic_and_english_and_remain_private(): void
    {
        Storage::fake('local');
        [$tenant,$user]=$this->tenantAdmin('pdf-owner'); [$other,$otherUser]=$this->tenantAdmin('pdf-other');
        app(BillingWalletService::class)->credit($tenant,'48.25','EGP','topup','pdf-receipt-credit','PDF-TOPUP-REF','PDF receipt test.');
        $receipt=DB::table('billing_credit_receipts')->where('tenant_id',$tenant->id)->first();
        $invoiceId=DB::table('billing_invoices')->insertGetId(['tenant_id'=>$tenant->id,'number'=>'INV-PDF-2026-0042','billing_period'=>'2026-11','currency'=>'EGP','total'=>'123.45','paid_amount'=>'23.45','status'=>'partial','due_at'=>now()->addDays(10),'created_at'=>now(),'updated_at'=>now()]);
        $snapshot=$this->rawSnapshot($tenant->id,'billing_summary',[]);
        DB::table('charge_previews')->insert(['tenant_id'=>$tenant->id,'billing_period'=>'2026-11','metric'=>'bunny_monthly_usage_amount','watermark'=>str_repeat('b',64),'units'=>'12.5','unit_price'=>'1.0','markup_percent'=>'0','amount'=>'12.50','data_quality'=>'estimated','units_data_quality'=>'exact','amount_data_quality'=>'estimated','currency'=>'EGP','status'=>'held','hold_reason'=>'test_hold','source_snapshot_id'=>$snapshot,'calculation_inputs'=>json_encode(['formula'=>'12.5 × 1.0']),'created_at'=>now(),'updated_at'=>now()]);
        $signed=URL::temporarySignedRoute('billing.receipt',now()->addMinutes(5),['receipt'=>$receipt->id,'locale'=>'ar']);
        foreach (['ar','en'] as $locale) {
            $localizedReceipt=URL::temporarySignedRoute('billing.receipt',now()->addMinutes(5),['receipt'=>$receipt->id,'locale'=>$locale]);
            $receiptResponse=$this->actingAs($user)->withHeader('X-Tenant-ID',(string)$tenant->id)->get($localizedReceipt);
            $receiptResponse->assertOk()->assertHeader('Content-Type','application/pdf');
            $receiptPdf=$receiptResponse->streamedContent();
            $this->assertStringStartsWith('%PDF-',$receiptPdf);
            $this->assertStringContainsString($locale === 'ar' ? '/Lang (ar)' : '/Lang (en)',$receiptPdf);
            $this->assertPdfText($receiptPdf,$receipt->receipt_number);
            $this->assertPdfText($receiptPdf,'48.25');
            $invoiceResponse=$this->get('/api/v1/teacher/billing/topups/invoices/'.$invoiceId.'?locale='.$locale);
            $invoiceResponse->assertOk()->assertHeader('Content-Type','application/pdf');
            $invoicePdf=$invoiceResponse->streamedContent();
            $this->assertStringStartsWith('%PDF-',$invoicePdf);
            if ($locale === 'ar') $this->assertStringContainsString('/Direction /R2L',$invoicePdf);
            else $this->assertStringNotContainsString('/Direction /R2L',$invoicePdf);
            $this->assertPdfText($invoicePdf,'INV-PDF-2026-0042');
            $this->assertPdfText($invoicePdf,'123.45');
            $statement=$this->get('/api/v1/teacher/billing/statements/2026-11?locale='.$locale);
            $statement->assertOk()->assertHeader('Content-Type','application/pdf');
            $statementPdf=$statement->streamedContent();
            $this->assertStringStartsWith('%PDF-',$statementPdf);
            $this->assertPdfText($statementPdf,'12.5');
        }
        $invoiceCsv=$this->actingAs($user)->withHeader('X-Tenant-ID',(string)$tenant->id)->get('/api/v1/teacher/billing/topups/invoices/'.$invoiceId.'?format=csv');
        $invoiceCsv->assertOk()->assertHeader('Content-Type','text/csv; charset=UTF-8');
        $this->assertStringContainsString('INV-PDF-2026-0042',$invoiceCsv->streamedContent());
        $this->actingAs($otherUser)->withHeader('X-Tenant-ID',(string)$other->id)->get($signed)->assertNotFound();
        Auth::forgetGuards();
        $this->withHeader('X-Tenant-ID',(string)$tenant->id)->get('/api/v1/teacher/billing/topups/invoices/'.$invoiceId)->assertUnauthorized();
        $this->actingAs($otherUser)->withHeader('X-Tenant-ID',(string)$other->id)->get('/api/v1/teacher/billing/topups/invoices/'.$invoiceId)->assertNotFound();
    }

    public function test_all_tenant_and_platform_billing_routes_require_authentication(): void
    {
        $authTenant=Tenant::factory()->create(['currency'=>'EGP']);
        $tenantRoutes=[
            ['GET','/api/v1/teacher/billing/usage'],['GET','/api/v1/teacher/billing/usage/videos'],['GET','/api/v1/teacher/billing/usage/videos/video-a'],
            ['GET','/api/v1/teacher/billing/statements/2026-12'],['GET','/api/v1/teacher/billing/topups'],['POST','/api/v1/teacher/billing/topups/gateway'],
            ['POST','/api/v1/teacher/billing/topups/manual'],['POST','/api/v1/teacher/billing/topups/vouchers/redeem'],['POST','/api/v1/teacher/billing/topups/1/cancel'],
            ['GET','/api/v1/teacher/billing/topups/receipts/1'],['GET','/api/v1/teacher/billing/topups/invoices/1'],
        ];
        foreach ($tenantRoutes as [$method,$uri]) $this->withHeader('X-Tenant-ID',(string)$authTenant->id)->json($method,$uri)->assertUnauthorized($method.' '.$uri);
        $platformRoutes=[
            ['GET','/api/platform/billing-topups'],['PUT','/api/platform/billing-topups/methods'],['PUT','/api/platform/billing-topups/transfer-details'],
            ['PUT','/api/platform/billing-topups/gateway-fees'],['PUT','/api/platform/billing-topups/notification-webhooks'],['PUT','/api/platform/billing-topups/document-branding'],
            ['PUT','/api/platform/billing-topups/tenants/1/wallet-policy'],['GET','/api/platform/billing-topups/tenants/1/wallet-policy'],
            ['POST','/api/platform/billing-topups/vouchers'],['POST','/api/platform/billing-topups/vouchers/1/revoke'],['POST','/api/platform/billing-topups/packages'],
            ['PUT','/api/platform/billing-topups/packages/1'],['POST','/api/platform/billing-topups/requests/1/review'],['GET','/api/platform/billing-topups/requests/1/receipt'],
            ['PUT','/api/platform/billing-topups/tenants/1/postpaid'],['POST','/api/platform/billing-topups/tenants/1/invoices'],['GET','/api/platform/bunny-usage'],
            ['GET','/api/platform/bunny-usage/audit'],['POST','/api/platform/bunny-usage/previews/1/recheck'],['GET','/api/platform/bunny-usage/snapshots/1'],
            ['PUT','/api/platform/bunny-usage/charging-mode'],['POST','/api/platform/bunny-usage/pricing'],['POST','/api/platform/bunny-usage/invoice-checks'],
            ['PUT','/api/platform/bunny-usage/region-mappings'],['PUT','/api/platform/bunny-usage/storage-pricing-mode'],['GET','/api/platform/billing-wallets'],
            ['POST','/api/platform/billing-wallets/1/allocations'],['GET','/api/platform/billing-wallets/1/transactions'],
        ];
        foreach ($platformRoutes as [$method,$uri]) $this->json($method,$uri)->assertUnauthorized();
    }

    public function test_voucher_unknown_and_tenant_restricted_codes_have_the_same_public_error(): void
    {
        [$tenant,$user]=$this->tenantAdmin('voucher-errors');
        $other=Tenant::factory()->create(['currency'=>'EGP']);
        $vouchers=app(BillingVoucherService::class);
        $unknown=$vouchers->generateBatch(['label'=>'unknown','value'=>'5.00','currency'=>'EGP','codes'=>[true]],$user)['codes'][0];
        DB::table('billing_vouchers')->where('code_hash',hash('sha256',$unknown))->delete();
        $restricted=$vouchers->generateBatch(['label'=>'restricted','value'=>'5.00','currency'=>'EGP','tenant_id'=>$other->id,'codes'=>[true]],$user)['codes'][0];
        $unknownResponse=$this->actingAs($user)->withHeader('X-Tenant-ID',(string)$tenant->id)->postJson('/api/v1/teacher/billing/topups/vouchers/redeem',['code'=>$unknown]);
        $restrictedResponse=$this->postJson('/api/v1/teacher/billing/topups/vouchers/redeem',['code'=>$restricted]);
        $unknownResponse->assertUnprocessable()->assertJsonPath('errors.voucher.0','Voucher is unavailable or not valid for this tenant.');
        $restrictedResponse->assertUnprocessable()->assertJsonPath('errors.voucher.0','Voucher is unavailable or not valid for this tenant.');
        $this->assertSame($unknownResponse->json('errors.voucher'),$restrictedResponse->json('errors.voucher'));
    }

    public function test_scheduled_ledger_integrity_check_detects_and_resolves_balance_mismatch(): void
    {
        [$tenant,$user]=$this->tenantAdmin('ledger-integrity');
        app(BillingWalletService::class)->credit($tenant,'12.00','EGP','topup','integrity-credit','INTEGRITY-1','Integrity fixture.');
        DB::table('billing_wallets')->where('tenant_id',$tenant->id)->update(['balance'=>'13.00']);
        $mismatch=app(BillingIntegrityService::class)->verify();
        $this->assertSame('mismatch',$mismatch['status']);
        $this->assertSame('wallet_balance',$mismatch['mismatches'][0]['type']);
        DB::table('billing_wallets')->where('tenant_id',$tenant->id)->update(['balance'=>'12.00']);
        $healthy=app(BillingIntegrityService::class)->verify();
        $this->assertSame('healthy',$healthy['status']);
        $this->assertDatabaseHas('billing_integrity_runs',['status'=>'healthy','mismatches'=>0]);
    }

    public function test_zero_balance_policy_enforces_configured_restriction_after_grace_and_never_removes_content(): void
    {
        [$tenant,$user]=$this->tenantAdmin('zero-wallet-policy');
        $tenant->settings_json=['billing'=>['low_balance_threshold'=>'25.00','zero_balance_policy'=>'grace','zero_balance_grace_days'=>2,'zero_balance_grace_restriction'=>'block_uploads']];
        $tenant->save();
        $headers=['X-Tenant-ID'=>(string)$tenant->id];
        $initial=$this->actingAs($user)->withHeaders($headers)->postJson('/api/v1/media/upload-intents',[]);
        $this->assertNotSame(402,$initial->status(),'The configured grace period must keep uploads open before expiry.');
        $this->assertNotEmpty(data_get($tenant->fresh()->settings_json,'billing.zero_balance_since'));
        $this->travel(3)->days();
        $expired=$this->actingAs($user)->withHeaders($headers)->postJson('/api/v1/media/upload-intents',[]);
        $expired->assertStatus(402);
        $this->assertDatabaseCount('media_assets',0);
    }

    private function tenantAdmin(string $suffix): array
    {
        $tenant=Tenant::factory()->create(['currency'=>'EGP','slug'=>$suffix]);
        $user=User::factory()->create();
        $membership=TenantUser::factory()->create(['tenant_id'=>$tenant->id,'user_id'=>$user->id,'status'=>'active']);
        $role=Role::factory()->create(['tenant_id'=>$tenant->id,'slug'=>'tenant_admin']);
        $membership->roles()->attach($role->id,['tenant_id'=>$tenant->id]);
        return [$tenant,$user];
    }

    private function rawSnapshot(int $tenantId,string $scope,array $payload): int
    {
        return DB::table('bunny_raw_snapshots')->insertGetId(['tenant_id'=>$tenantId,'scope'=>$scope,'endpoint'=>'/fixture','request_params'=>'{}','payload'=>json_encode($payload),'raw_body'=>encrypt(json_encode($payload)),'payload_hash'=>hash('sha256',json_encode($payload)),'fetched_at'=>now('UTC'),'http_status'=>200,'created_at'=>now(),'updated_at'=>now()]);
    }

    private function usage(int $tenantId,int $snapshot,string $metric,string $subjectType,string $subjectId,string $value,string $unit,string $quality): void
    {
        DB::table('usage_snapshots')->insert(['tenant_id'=>$tenantId,'usage_date'=>now('UTC')->toDateString(),'metric'=>$metric,'subject_type'=>$subjectType,'subject_id'=>$subjectId,'value'=>$value,'unit'=>$unit,'data_quality'=>$quality,'method'=>'Fixture-derived by BunnyUsageDeriver.','source_snapshot_id'=>$snapshot,'observed_at'=>now('UTC'),'created_at'=>now(),'updated_at'=>now()]);
    }

    private function assertPdfText(string $pdf, string $text): void
    {
        $utf16 = mb_convert_encoding($text, 'UTF-16BE', 'UTF-8');
        $this->assertTrue(str_contains($pdf, $utf16), 'Expected PDF text was not embedded: '.$text);
    }
}
