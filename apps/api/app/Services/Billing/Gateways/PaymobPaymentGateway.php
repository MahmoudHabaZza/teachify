<?php

namespace App\Services\Billing\Gateways;

use App\Services\Payments\PaymobService;

class PaymobPaymentGateway implements PaymentGateway
{
    public function __construct(private readonly PaymobService $paymob) {}

    public function name(): string { return 'paymob'; }

    public function checkout(array $config, string $reference, string $amount, string $currency, array $customer, string $webhookUrl, string $returnUrl): array
    {
        $result = $this->paymob->createPaymentLink($config, $reference, $amount, $currency, $customer, $webhookUrl, $returnUrl);
        return ['provider_order_id' => $result['order_id'], 'checkout_url' => $result['url']];
    }

    public function verify(array $payload, string $signature, array $config): bool
    {
        return $this->paymob->verifyCallback($payload, $signature, (string) ($config['hmac_secret'] ?? ''));
    }
}
