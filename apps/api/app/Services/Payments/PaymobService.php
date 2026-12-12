<?php

namespace App\Services\Payments;

use App\Services\Payments\Exceptions\PaymentGatewayException;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

class PaymobService
{
    private const LIVE_BASE_URL = 'https://accept.paymob.com';

    private const TEST_BASE_URL = 'https://accept.paymobsolutions.com';

    private const TIMEOUT = 30;

    private const HMAC_FIELDS = [
        'amount_cents',
        'created_at',
        'currency',
        'error_occured',
        'has_parent_transaction',
        'id',
        'integration_id',
        'is_3d_secure',
        'is_auth',
        'is_capture',
        'is_refunded',
        'is_standalone_payment',
        'is_voided',
        'order',
        'owner',
        'pending',
        'source_data.pan',
        'source_data.sub_type',
        'source_data.type',
        'success',
    ];

    /**
     * Verify the tenant's Paymob API key before enabling the gateway.
     *
     * @param  array<string, mixed>  $config
     */
    public function verifyCredentials(array $config): void
    {
        $this->accessToken($config);
    }

    /**
     * Return the quoted amount unchanged, normalizing the regional Saudi code
     * to the ISO currency code expected by Paymob.
     *
     * @return array{amount: string, currency: string}
     */
    public function amountForPayment(string $amount, string $currency): array
    {
        if (! $this->isValidDecimalAmount($amount)) {
            throw new PaymentGatewayException('مبلغ الدفع غير صالح لعملية Paymob.');
        }

        $sourceCurrency = strtoupper($currency) === 'SR' ? 'SAR' : strtoupper($currency);
        if (! preg_match('/^[A-Z]{3}$/', $sourceCurrency)) {
            throw new PaymentGatewayException('عملة السعر المحددة غير صالحة لعملية Paymob.');
        }

        return [
            'amount' => $this->formatAmount($amount),
            'currency' => $sourceCurrency,
        ];
    }

    /**
     * Create a hosted Paymob checkout URL using the tenant's card integration.
     *
     * @param  array<string, mixed>  $config
     * @param  array{first_name: string, last_name: string, email: string, phone: string, country: string}  $customer
     * @return array{order_id: string, transaction_id: string, url: string}
     */
    public function createPaymentLink(
        array $config,
        string $reference,
        string $amount,
        string $currency,
        array $customer,
        string $notificationUrl,
        string $redirectionUrl,
    ): array {
        $amountCents = $this->amountInCents($amount);
        if (empty($config['integration_id']) || empty($config['iframe_id'])) {
            throw new PaymentGatewayException('بيانات ربط Paymob غير مكتملة. راجع معرف التكامل ومعرف iframe.');
        }

        $baseUrl = $this->baseUrl($config);
        $token = $this->accessToken($config, $baseUrl);

        $order = $this->post($baseUrl, '/api/ecommerce/orders', [
            'auth_token' => $token,
            'delivery_needed' => false,
            'amount_cents' => $amountCents,
            'currency' => strtoupper($currency),
            'merchant_order_id' => $reference,
            'items' => [],
        ]);
        if (empty($order['id'])) {
            throw new PaymentGatewayException('لم يرجع Paymob رقم طلب صالحاً.');
        }

        $paymentKey = $this->post($baseUrl, '/api/acceptance/payment_keys', [
            'auth_token' => $token,
            'amount_cents' => $amountCents,
            'expiration' => 3600,
            'order_id' => $order['id'],
            'billing_data' => [
                'first_name' => $customer['first_name'] ?: 'Student',
                'last_name' => $customer['last_name'] ?: 'Teachify',
                'email' => $customer['email'] ?: 'customer@example.com',
                'phone_number' => $customer['phone'] ?: '01000000000',
                'apartment' => 'NA',
                'floor' => 'NA',
                'street' => 'NA',
                'building' => 'NA',
                'shipping_method' => 'NA',
                'postal_code' => 'NA',
                'city' => 'NA',
                'country' => strtoupper($customer['country'] ?: 'EG'),
                'state' => 'NA',
            ],
            'currency' => strtoupper($currency),
            'integration_id' => (int) $config['integration_id'],
            'lock_order_when_paid' => true,
            'notification_url' => $notificationUrl,
            'redirection_url' => $redirectionUrl,
        ]);

        if (empty($paymentKey['token']) || ! is_string($paymentKey['token'])) {
            throw new PaymentGatewayException('لم يرجع Paymob مفتاح دفع صالحاً.');
        }

        return [
            'order_id' => (string) $order['id'],
            'transaction_id' => '',
            'url' => $baseUrl.'/api/acceptance/iframes/'
                .rawurlencode((string) $config['iframe_id'])
                .'?payment_token='.rawurlencode($paymentKey['token']),
        ];
    }

    /**
     * Verify a Paymob transaction callback using the tenant's HMAC secret.
     *
     * @param  array<string, mixed>  $payload
     */
    public function verifyCallback(array $payload, string $hmac, string $hmacSecret): bool
    {
        if ($hmac === '' || $hmacSecret === '') {
            return false;
        }

        $values = [];
        foreach (self::HMAC_FIELDS as $field) {
            $value = $this->fieldValue($payload, $field);
            if (is_bool($value)) {
                $value = $value ? 'true' : 'false';
            }
            $values[] = (string) ($value ?? 'false');
        }

        $expected = hash_hmac('sha512', implode('', $values), $hmacSecret);

        return hash_equals(strtolower($expected), strtolower($hmac));
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    private function fieldValue(array $payload, string $field): mixed
    {
        if ($field === 'is_refunded' && ! array_key_exists($field, $payload)) {
            return $payload['is_refund'] ?? null;
        }

        if ($field === 'order' && is_array($payload['order'] ?? null)) {
            return $payload['order']['id'] ?? null;
        }

        if (array_key_exists($field, $payload)) {
            return $payload[$field];
        }

        if (str_starts_with($field, 'source_data.')) {
            return $payload[$field]
                ?? $payload[str_replace('.', '_', $field)]
                ?? data_get($payload, $field);
        }

        return $payload[$field] ?? null;
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    private function post(string $baseUrl, string $path, array $payload): array
    {
        try {
            $response = Http::acceptJson()
                ->asJson()
                ->timeout(self::TIMEOUT)
                ->post($baseUrl.$path, $payload);
        } catch (ConnectionException $exception) {
            throw new PaymentGatewayException('تعذّر الاتصال بـ Paymob، حاول مرة أخرى لاحقاً.', previous: $exception);
        }

        $body = $response->json();
        if ($response->failed() || ! is_array($body)) {
            throw new PaymentGatewayException('رفض Paymob طلب الدفع. تحقق من بيانات الربط والعملة.');
        }

        return $body;
    }

    /**
     * Base URL matching the tenant's configured Paymob environment.
     *
     * Paymob uses a separate host for sandbox credentials. Tokens and iframe
     * URLs must be created on the same host as the configured environment,
     * otherwise the hosted checkout can reject them at runtime.
     *
     * @param  array<string, mixed>  $config
     */
    private function baseUrl(array $config): string
    {
        return ($config['environment'] ?? 'live') === 'test'
            ? self::TEST_BASE_URL
            : self::LIVE_BASE_URL;
    }

    /**
     * @param  array<string, mixed>  $config
     */
    private function accessToken(array $config, ?string $baseUrl = null): string
    {
        if (empty($config['api_key'])) {
            throw new PaymentGatewayException('أدخل مفتاح API الخاص بحساب Paymob.');
        }

        $body = $this->post($baseUrl ?? $this->baseUrl($config), '/api/auth/tokens', ['api_key' => $config['api_key']]);
        if (empty($body['token']) || ! is_string($body['token'])) {
            throw new PaymentGatewayException('تعذّر التحقق من مفتاح API الخاص بـ Paymob.');
        }

        return $body['token'];
    }

    private function amountInCents(string $amount): int
    {
        if (! $this->isValidDecimalAmount($amount) || bccomp($amount, '100000000', 2) > 0) {
            throw new PaymentGatewayException('مبلغ الدفع غير صالح لعملية Paymob.');
        }

        return (int) bcmul($amount, '100', 0);
    }

    private function formatAmount(string $amount): string
    {
        if (! $this->isValidDecimalAmount($amount)) {
            throw new PaymentGatewayException('مبلغ الدفع غير صالح لعملية Paymob.');
        }

        return bcadd($amount, '0', 2);
    }

    private function isValidDecimalAmount(string $amount): bool
    {
        return preg_match('/^\d{1,16}(?:\.\d{1,2})?$/', $amount) === 1 && bccomp($amount, '0', 2) > 0;
    }
}
