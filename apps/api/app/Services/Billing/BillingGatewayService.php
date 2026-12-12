<?php

namespace App\Services\Billing;

use App\Models\Tenant;
use App\Services\Billing\Gateways\PaymentGateway;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class BillingGatewayService
{
    public function __construct(private readonly BillingMethodSettingsService $methods, private readonly BillingMoneyCalculator $money, private readonly PaymentGateway $gateway) {}

    public function create(Tenant $tenant, string $amount, string $currency, array $customer, string $baseUrl, ?int $packageId = null): object
    {
        if (! $this->methods->enabled('gateway', $tenant->id)) throw ValidationException::withMessages(['gateway' => ['Online payment is disabled.']]);
        if (! preg_match('/^(?=.*[1-9])\d{1,16}(?:\.\d{1,2})?$/', $amount)) throw ValidationException::withMessages(['amount' => ['Enter a valid payment amount.']]);
        $wallet = app(BillingWalletService::class)->wallet($tenant);
        if (strtoupper($currency) !== $wallet->currency) throw ValidationException::withMessages(['currency' => ['Payment currency must match the wallet currency.']]);
        $package = null;
        if ($packageId) {
            if (! $this->methods->enabled('package', $tenant->id)) throw ValidationException::withMessages(['package_id' => ['Prepaid packages are disabled.']]);
            $package = DB::table('billing_topup_packages')->where('id', $packageId)->where('active', true)->first();
            if (! $package || $package->currency !== $wallet->currency) throw ValidationException::withMessages(['package_id' => ['The selected package is unavailable or uses another currency.']]);
            $amount = (string) $package->price;
        }
        $config = config('services.billing_paymob');
        if (! $config['enabled'] || empty($config['api_key']) || empty($config['hmac_secret']) || empty($config['integration_id']) || empty($config['iframe_id'])) throw ValidationException::withMessages(['gateway' => ['Paymob billing credentials are not configured.']]);
        $feeSetting = DB::table('billing_gateway_fee_settings')->where('tenant_scope_id', $tenant->id)->first()
            ?: DB::table('billing_gateway_fee_settings')->where('tenant_scope_id', 0)->first();
        $feeEnabled = $feeSetting ? (bool) $feeSetting->fee_enabled : (bool) config('services.billing_paymob.fee_enabled', false);
        $feePercent = $feeSetting ? (string) $feeSetting->fee_percent : (string) $config['fee_percent'];
        $feeFixed = $feeSetting ? (string) $feeSetting->fee_fixed : (string) $config['fee_fixed'];
        $fee = $feeEnabled ? $this->money->roundHalfUp(bcadd(bcdiv(bcmul($amount, $feePercent, 8), '100', 8), $feeFixed, 8), 2) : '0.00';
        $charged = bcadd($amount, $fee, 2);
        $reference = 'BILLPAY-'.strtoupper(bin2hex(random_bytes(12)));
        $paymentId = DB::table('billing_gateway_payments')->insertGetId([
            'tenant_id' => $tenant->id, 'package_id' => $package?->id, 'reference' => $reference, 'provider' => $this->gateway->name(), 'status' => 'creating',
            'base_amount' => $package ? $package->credit_amount : $amount, 'fee_amount' => $fee, 'charged_amount' => $charged, 'currency' => $wallet->currency,
            'ledger_idempotency_key' => 'gateway:'.$this->gateway->name().':'.$reference, 'expires_at' => now()->addHour(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $customer['country'] ??= 'EG';
        $checkout = $this->gateway->checkout($config, $reference, $charged, $wallet->currency, $customer, $baseUrl.'/api/v1/payments/billing-paymob/webhook', $baseUrl.'/teacher/billing/topups?payment='.$reference);
        DB::table('billing_gateway_payments')->where('id', $paymentId)->update(['provider_order_id' => $checkout['provider_order_id'], 'checkout_url' => $checkout['checkout_url'], 'status' => 'pending', 'updated_at' => now()]);
        return DB::table('billing_gateway_payments')->find($paymentId);
    }

    public function webhook(array $payload, string $signature): array
    {
        $encrypted = \Illuminate\Support\Facades\Crypt::encryptString(json_encode($payload, JSON_THROW_ON_ERROR));
        $transactionId = (string) ($payload['id'] ?? '');
        $order = $payload['order'] ?? null;
        $orderId = (string) (is_array($order) ? ($order['id'] ?? '') : $order);
        $reference = (string) ((is_array($order) ? ($order['merchant_order_id'] ?? '') : '') ?: ($payload['merchant_order_id'] ?? ''));
        $payment = DB::table('billing_gateway_payments')->where('reference', $reference)->orWhere('provider_order_id', $orderId)->first();
        $config = config('services.billing_paymob');
        $valid = $payment && $this->gateway->verify($payload, $signature, $config);
        $eventKey = $transactionId !== '' ? 'paymob:'.$transactionId : null;
        $logId = DB::table('billing_gateway_webhooks')->insertGetId(['provider' => 'paymob', 'event_key' => $eventKey, 'payload_encrypted' => $encrypted, 'signature_valid' => $valid, 'status' => $valid ? 'verified' : 'rejected', 'failure_reason' => $valid ? null : 'invalid_signature_or_reference', 'created_at' => now()]);
        if (! $valid) return ['accepted' => false, 'log_id' => $logId];

        return $this->withPaymentMutex((int) $payment->id, fn (): array => DB::transaction(function () use ($payment, $payload, $transactionId, $orderId, $logId, $config): array {
            $locked = DB::table('billing_gateway_payments')->where('id', $payment->id)->lockForUpdate()->first();
            $amountCents = filter_var($payload['amount_cents'] ?? null, FILTER_VALIDATE_INT);
            $expectedCents = (int) bcmul((string) $locked->charged_amount, '100', 0);
            $matches = $amountCents !== false && $amountCents === $expectedCents
                && strtoupper((string) ($payload['currency'] ?? '')) === strtoupper($locked->currency)
                && $orderId !== '' && $orderId === (string) $locked->provider_order_id
                && (int) ($payload['integration_id'] ?? 0) === (int) $config['integration_id'];
            if (! $matches) {
                DB::table('billing_gateway_webhooks')->where('id', $logId)->update(['status' => 'rejected', 'failure_reason' => 'amount_currency_or_order_mismatch']);
                return ['accepted' => false, 'log_id' => $logId];
            }
            if ($locked->status === 'succeeded') return ['accepted' => true, 'credited' => false, 'duplicate' => true, 'log_id' => $logId];
            $success = filter_var($payload['success'] ?? false, FILTER_VALIDATE_BOOLEAN)
                && ! filter_var($payload['pending'] ?? false, FILTER_VALIDATE_BOOLEAN)
                && ! filter_var($payload['error_occured'] ?? false, FILTER_VALIDATE_BOOLEAN)
                && ! filter_var($payload['is_refunded'] ?? $payload['is_refund'] ?? false, FILTER_VALIDATE_BOOLEAN)
                && ! filter_var($payload['is_voided'] ?? false, FILTER_VALIDATE_BOOLEAN);
            if (! $success) {
                if ($locked->status === 'pending') DB::table('billing_gateway_payments')->where('id', $locked->id)->update(['status' => 'failed', 'updated_at' => now()]);
                return ['accepted' => true, 'credited' => false, 'log_id' => $logId];
            }
            if (! in_array($locked->status, ['pending', 'failed'], true) || ($locked->expires_at && now()->greaterThan($locked->expires_at))) {
                DB::table('billing_gateway_webhooks')->where('id', $logId)->update(['status' => 'rejected', 'failure_reason' => 'payment_expired_or_not_pending']);
                return ['accepted' => false, 'log_id' => $logId];
            }
            if (DB::table('billing_gateway_payments')->where('provider_transaction_id', $transactionId)->where('id', '<>', $locked->id)->exists()) return ['accepted' => false, 'log_id' => $logId];
            $tenant = Tenant::withoutGlobalScopes()->findOrFail($locked->tenant_id);
            $result = app(BillingWalletService::class)->credit($tenant, (string) $locked->base_amount, $locked->currency, 'topup', $locked->ledger_idempotency_key, 'PAYMOB-'.$transactionId, 'Paymob wallet top-up; gateway fee '.$locked->fee_amount.' '.$locked->currency.' was charged separately.', null, ['gateway' => 'paymob', 'gateway_transaction_id' => $transactionId, 'base_amount' => $locked->base_amount, 'fee_amount' => $locked->fee_amount, 'charged_amount' => $locked->charged_amount]);
            app(BillingCreditReceiptService::class)->issue($result['transaction'], 'paymob');
            if ($locked->package_id) {
                $package = DB::table('billing_topup_packages')->where('id', $locked->package_id)->first();
                if ($package && bccomp((string) $package->bonus_amount, '0.00', 2) > 0) {
                    $bonus = app(BillingWalletService::class)->credit($tenant, (string) $package->bonus_amount, $locked->currency, 'topup', $locked->ledger_idempotency_key.':bonus', 'PAYMOB-'.$transactionId.'-BONUS', 'Prepaid package bonus credit.', null, ['gateway' => 'paymob', 'gateway_transaction_id' => $transactionId, 'package_id' => $package->id, 'bonus' => true]);
                    app(BillingCreditReceiptService::class)->issue($bonus['transaction'], 'package_bonus');
                }
            }
            DB::table('billing_gateway_payments')->where('id', $locked->id)->update(['status' => 'succeeded', 'provider_transaction_id' => $transactionId, 'updated_at' => now()]);
            DB::table('billing_gateway_webhooks')->where('id', $logId)->update(['status' => 'credited']);
            DB::table('billing_payment_audits')->insert(['tenant_id' => $tenant->id, 'action' => 'gateway_payment_credited', 'subject_type' => 'gateway_payment', 'subject_id' => (string) $locked->id, 'data' => json_encode(['provider_transaction_id' => $transactionId, 'base_amount' => $locked->base_amount, 'fee_amount' => $locked->fee_amount], JSON_THROW_ON_ERROR), 'created_at' => now()]);
            return ['accepted' => true, 'credited' => ! $result['already_applied'], 'log_id' => $logId];
        }, attempts: 3));
    }

    private function withPaymentMutex(int $paymentId, \Closure $callback): mixed
    {
        $directory = storage_path('framework/locks');
        if (! is_dir($directory) && ! mkdir($directory, 0770, true) && ! is_dir($directory)) throw new \RuntimeException('Unable to initialize payment lock directory.');
        $handle = fopen($directory.'/billing-gateway-payment-'.$paymentId.'.lock', 'c');
        if ($handle === false) throw new \RuntimeException('Unable to acquire payment lock.');
        try {
            if (! flock($handle, LOCK_EX)) throw new \RuntimeException('Unable to acquire payment lock.');
            return $callback();
        } finally {
            flock($handle, LOCK_UN);
            fclose($handle);
        }
    }
}
