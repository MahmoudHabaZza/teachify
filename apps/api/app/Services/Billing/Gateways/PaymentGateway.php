<?php

namespace App\Services\Billing\Gateways;

interface PaymentGateway
{
    public function name(): string;

    /** @return array{provider_order_id:string,checkout_url:string} */
    public function checkout(array $config, string $reference, string $amount, string $currency, array $customer, string $webhookUrl, string $returnUrl): array;

    public function verify(array $payload, string $signature, array $config): bool;
}
