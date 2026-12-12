<?php

namespace Tests\Support;

use App\Services\Billing\Gateways\PaymentGateway;

class ConcurrentBillingPaymentGateway implements PaymentGateway
{
    public function name(): string { return 'paymob'; }
    public function checkout(array $config, string $reference, string $amount, string $currency, array $customer, string $webhookUrl, string $returnUrl): array { return ['provider_order_id' => 'worker-order', 'checkout_url' => 'https://sandbox.invalid']; }
    public function verify(array $payload, string $signature, array $config): bool { return hash_equals('worker-hmac', $signature); }
}
