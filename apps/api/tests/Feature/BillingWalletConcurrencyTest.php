<?php

namespace Tests\Feature;

use App\Models\BillingWallet;
use App\Models\BillingWalletTransaction;
use App\Models\Tenant;
use App\Models\User;
use App\Services\Billing\BunnyRawSnapshotWriter;
use App\Services\Billing\BillingVoucherService;
use App\Services\Bunny\DTO\BunnyApiResponse;
use Illuminate\Console\Command;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\Concerns\InteractsWithConsole;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class BillingWalletConcurrencyTest extends TestCase
{
    private string $databasePath;

    private string $barrierPath;

    protected function setUp(): void
    {
        parent::setUp();

        $directory = storage_path('framework/testing');
        if (! is_dir($directory)) {
            mkdir($directory, 0777, true);
        }

        $this->databasePath = $directory.'/billing-wallet-concurrency-'.bin2hex(random_bytes(6)).'.sqlite';
        $this->barrierPath = $this->databasePath.'.go';
        touch($this->databasePath);

        config(['database.default' => 'sqlite']);
        config(['database.connections.sqlite.database' => $this->databasePath]);
        DB::purge('sqlite');
        Artisan::call('migrate:fresh', ['--database' => 'sqlite', '--force' => true]);
    }

    protected function tearDown(): void
    {
        DB::purge('sqlite');
        @unlink($this->barrierPath);
        @unlink($this->databasePath);

        parent::tearDown();
    }

    public function test_two_simultaneous_allocations_with_same_key_apply_once(): void
    {
        $tenant = Tenant::factory()->create();
        $actor = User::factory()->create();
        DB::purge('sqlite');

        $worker = base_path('tests/Support/billing_wallet_allocation_worker.php');
        $workerEnvironment = ['APP_ENV' => 'testing', 'DB_CONNECTION' => 'sqlite', 'DB_DATABASE' => $this->databasePath, 'DB_URL' => ''];
        $first = new Process([PHP_BINARY, $worker, $this->databasePath, (string) $tenant->id, (string) $actor->id, $this->barrierPath], null, $workerEnvironment);
        $second = new Process([PHP_BINARY, $worker, $this->databasePath, (string) $tenant->id, (string) $actor->id, $this->barrierPath], null, $workerEnvironment);
        $first->start();
        $second->start();
        file_put_contents($this->barrierPath, 'go');
        $first->wait();
        $second->wait();

        $this->assertTrue($first->isSuccessful(), $first->getErrorOutput());
        $this->assertTrue($second->isSuccessful(), $second->getErrorOutput());

        $payloads = [json_decode($first->getOutput(), true, flags: JSON_THROW_ON_ERROR), json_decode($second->getOutput(), true, flags: JSON_THROW_ON_ERROR)];
        $this->assertSame($payloads[0]['transaction_id'], $payloads[1]['transaction_id']);
        $this->assertEqualsCanonicalizing([false, true], [$payloads[0]['already_applied'], $payloads[1]['already_applied']]);

        $this->assertSame(1, BillingWalletTransaction::withoutGlobalScopes()->where('tenant_id', $tenant->id)->count());
        $this->assertSame('11.00', BillingWallet::withoutGlobalScopes()->where('tenant_id', $tenant->id)->firstOrFail()->balance);
    }

    public function test_two_simultaneous_usage_charges_with_same_idempotency_key_apply_once(): void
    {
        $tenant = Tenant::factory()->create(['currency' => 'USD']);
        $actor = User::factory()->create();
        $raw = '[{"PullZoneId":101,"MonthlyUsage":10,"MonthlyBandwidthUsed":123}]';
        $snapshot = app(BunnyRawSnapshotWriter::class)->store(null, 'billing_summary', new BunnyApiResponse('/billing/summary', json_decode($raw, true), $raw, 200));
        app(\App\Services\Billing\BillingWalletService::class)->credit($tenant, '20.00', 'USD', 'topup', 'seed-credit', 'SEED-CREDIT', 'Concurrency test starting balance.', $actor);
        DB::purge();

        $worker = base_path('tests/Support/billing_wallet_allocation_worker.php');
        $workerEnvironment = ['APP_ENV' => 'testing', 'DB_CONNECTION' => 'sqlite', 'DB_DATABASE' => $this->databasePath, 'DB_URL' => ''];
        $first = new Process([PHP_BINARY, $worker, $this->databasePath, (string) $tenant->id, (string) $actor->id, $this->barrierPath, 'charge', (string) $snapshot->id], null, $workerEnvironment);
        $second = new Process([PHP_BINARY, $worker, $this->databasePath, (string) $tenant->id, (string) $actor->id, $this->barrierPath, 'charge', (string) $snapshot->id], null, $workerEnvironment);
        $first->start();
        $second->start();
        file_put_contents($this->barrierPath, 'go');
        $first->wait();
        $second->wait();

        $this->assertTrue($first->isSuccessful(), $first->getErrorOutput());
        $this->assertTrue($second->isSuccessful(), $second->getErrorOutput());
        $payloads = [json_decode($first->getOutput(), true, flags: JSON_THROW_ON_ERROR), json_decode($second->getOutput(), true, flags: JSON_THROW_ON_ERROR)];
        $this->assertSame($payloads[0]['transaction_id'], $payloads[1]['transaction_id']);
        $this->assertEqualsCanonicalizing([false, true], [$payloads[0]['already_applied'], $payloads[1]['already_applied']]);
        $this->assertSame(1, BillingWalletTransaction::withoutGlobalScopes()->where('tenant_id', $tenant->id)->where('type', 'usage_charge')->count());
        $this->assertSame('10.00', BillingWallet::withoutGlobalScopes()->where('tenant_id', $tenant->id)->firstOrFail()->balance);
    }

    public function test_two_simultaneous_redemptions_of_the_same_voucher_credit_once(): void
    {
        $tenant = Tenant::factory()->create(['currency' => 'EGP']);
        $actor = User::factory()->create();
        $batch = app(BillingVoucherService::class)->generateBatch(['label' => 'Concurrent', 'value' => '25.00', 'currency' => 'EGP', 'codes' => [true]], $actor);
        $code = $batch['codes'][0];
        DB::purge();

        $worker = base_path('tests/Support/billing_wallet_allocation_worker.php');
        $environment = ['APP_ENV' => 'testing', 'DB_CONNECTION' => 'sqlite', 'DB_DATABASE' => $this->databasePath, 'DB_URL' => ''];
        $first = new Process([PHP_BINARY, $worker, $this->databasePath, (string) $tenant->id, (string) $actor->id, $this->barrierPath, 'redeem', $code], null, $environment);
        $second = new Process([PHP_BINARY, $worker, $this->databasePath, (string) $tenant->id, (string) $actor->id, $this->barrierPath, 'redeem', $code], null, $environment);
        $first->start(); $second->start(); file_put_contents($this->barrierPath, 'go'); $first->wait(); $second->wait();

        $this->assertSame(1, (int) $first->isSuccessful() + (int) $second->isSuccessful());
        DB::purge();
        $this->assertSame(1, DB::table('billing_wallet_transactions')->where('tenant_id', $tenant->id)->where('type', 'voucher_redeem')->count());
        $this->assertSame(1, DB::table('billing_voucher_redemptions')->count());
        $this->assertSame('25.00', bcadd((string) DB::table('billing_wallets')->where('tenant_id', $tenant->id)->value('balance'), '0', 2));
    }

    public function test_two_simultaneous_success_webhooks_for_one_gateway_payment_credit_once(): void
    {
        $tenant = Tenant::factory()->create(['currency' => 'EGP']);
        $actor = User::factory()->create();
        DB::table('billing_gateway_payments')->insert([
            'tenant_id' => $tenant->id, 'reference' => 'BILLPAY-CONCURRENT', 'provider' => 'paymob', 'status' => 'pending',
            'base_amount' => '10.00', 'fee_amount' => '0.00', 'charged_amount' => '10.00', 'currency' => 'EGP',
            'provider_order_id' => 'concurrent-order', 'ledger_idempotency_key' => 'gateway:paymob:BILLPAY-CONCURRENT',
            'expires_at' => now()->addHour(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::purge();
        $worker = base_path('tests/Support/billing_wallet_allocation_worker.php');
        $environment = ['APP_ENV' => 'testing', 'DB_CONNECTION' => 'sqlite', 'DB_DATABASE' => $this->databasePath, 'DB_URL' => ''];
        $first = new Process([PHP_BINARY, $worker, $this->databasePath, (string) $tenant->id, (string) $actor->id, $this->barrierPath, 'gateway'], null, $environment);
        $second = new Process([PHP_BINARY, $worker, $this->databasePath, (string) $tenant->id, (string) $actor->id, $this->barrierPath, 'gateway'], null, $environment);
        $first->start(); $second->start(); file_put_contents($this->barrierPath, 'go'); $first->wait(); $second->wait();

        $this->assertTrue($first->isSuccessful(), $first->getErrorOutput());
        $this->assertTrue($second->isSuccessful(), $second->getErrorOutput());
        DB::purge();
        $this->assertSame(1, DB::table('billing_wallet_transactions')->where('tenant_id', $tenant->id)->where('type', 'topup')->count());
        $this->assertSame('10.00', bcadd((string) DB::table('billing_wallets')->where('tenant_id', $tenant->id)->value('balance'), '0', 2));
        $this->assertSame('succeeded', DB::table('billing_gateway_payments')->value('status'));
    }
}
