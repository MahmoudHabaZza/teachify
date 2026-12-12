<?php

declare(strict_types=1);

$databasePath = $argv[1] ?? '';
$tenantId = (int) ($argv[2] ?? 0);
$actorId = (int) ($argv[3] ?? 0);
$barrierPath = $argv[4] ?? '';
$mode = $argv[5] ?? 'allocation';
$sourceSnapshotId = (int) ($argv[6] ?? 0);
$voucherCode = $argv[6] ?? '';

putenv('APP_ENV=testing');
putenv('DB_CONNECTION=sqlite');
putenv('DB_DATABASE='.$databasePath);
putenv('DB_URL=');
$_ENV['APP_ENV'] = 'testing';
$_ENV['DB_CONNECTION'] = 'sqlite';
$_ENV['DB_DATABASE'] = $databasePath;
$_ENV['DB_URL'] = '';
$_SERVER['APP_ENV'] = 'testing';
$_SERVER['DB_CONNECTION'] = 'sqlite';
$_SERVER['DB_DATABASE'] = $databasePath;
$_SERVER['DB_URL'] = '';

$appRoot = dirname(__DIR__, 2);
require $appRoot.'/vendor/autoload.php';
$app = require $appRoot.'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

$deadline = microtime(true) + 15;
while (! is_file($barrierPath)) {
    if (microtime(true) >= $deadline) {
        fwrite(STDERR, "barrier timeout\n");
        exit(2);
    }
    usleep(1000);
}

try {
    $tenant = App\Models\Tenant::query()->findOrFail($tenantId);
    $actor = App\Models\User::query()->findOrFail($actorId);
    if ($mode === 'gateway') {
        require_once __DIR__.'/ConcurrentBillingPaymentGateway.php';
        config(['services.billing_paymob' => ['enabled' => true, 'environment' => 'test', 'api_key' => 'sandbox', 'hmac_secret' => 'secret', 'integration_id' => 42, 'iframe_id' => 3, 'fee_percent' => '0', 'fee_fixed' => '0.00']]);
        app()->instance(App\Services\Billing\Gateways\PaymentGateway::class, new Tests\Support\ConcurrentBillingPaymentGateway());
        $payload = ['id' => 'concurrent-tx', 'merchant_order_id' => 'BILLPAY-CONCURRENT', 'order' => ['id' => 'concurrent-order'], 'amount_cents' => 1000, 'currency' => 'EGP', 'integration_id' => 42, 'success' => true, 'pending' => false, 'error_occured' => false];
        $result = app(App\Services\Billing\BillingGatewayService::class)->webhook($payload, 'worker-hmac');
    } elseif ($mode === 'redeem') {
        $result = app(App\Services\Billing\BillingVoucherService::class)->redeem($tenant, $actor, $voucherCode, '127.0.0.1');
    } elseif ($mode === 'charge') {
        $result = app(App\Services\Billing\BillingWalletService::class)->chargeUsage(
            $tenant, '10.00', 'USD', 'same-concurrent-charge', 'CONCURRENT-CHARGE', $sourceSnapshotId,
            ['billing_period' => now('UTC')->format('Y-m'), 'metric' => 'bunny_monthly_usage_amount'],
        );
    } else {
        $result = app(App\Services\Billing\BillingWalletService::class)->allocate(
            $tenant,
            $actor,
            '11.00',
            'credit',
            'Concurrent idempotency test',
            'same-concurrent-request',
        );
    }

    if ($mode === 'gateway') {
        fwrite(STDOUT, json_encode($result, JSON_THROW_ON_ERROR));
    } else {
        fwrite(STDOUT, json_encode([
            'transaction_id' => $result['transaction']->id,
            'already_applied' => $result['already_applied'],
            'balance' => $result['wallet']->balance,
        ], JSON_THROW_ON_ERROR));
    }
} catch (Throwable $exception) {
    fwrite(STDERR, $exception::class.': '.$exception->getMessage()."\n");
    exit(1);
}
