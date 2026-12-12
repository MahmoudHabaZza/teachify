<?php

namespace App\Services\Payments;

use App\Services\Payments\Exceptions\PaymentGatewayException;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Thin HTTP client for the Fawaterk (فواتيرك) payment gateway.
 *
 * Docs: https://fawaterak-api.readme.io/
 */
class FawaterkService
{
    public const PROVIDER = 'fawaterk';

    private const STAGING_BASE_URL = 'https://staging.fawaterk.com';

    private const PRODUCTION_BASE_URL = 'https://app.fawaterk.com';

    private const TIMEOUT = 30;

    /**
     * Return the payment methods enabled for this merchant account.
     *
     * @param  array<string, mixed>  $config
     * @return list<array{payment_id: int, name_en: string, name_ar: string, redirect: bool}>
     *
     * @throws PaymentGatewayException
     */
    public function getPaymentMethods(array $config): array
    {
        try {
            $request = $this->authenticatedRequest($config);
            $response = $request
                ->acceptJson()
                ->timeout(self::TIMEOUT)
                ->get($this->baseUrl($config).($this->isOAuthConfig($config) ? '/api/v3/getTrPaymentmethods' : '/api/v2/getPaymentmethods'));
        } catch (ConnectionException $e) {
            throw new PaymentGatewayException('تعذّر الاتصال بفواتيرك. حاول مرة أخرى لاحقاً.', previous: $e, retryable: true);
        } catch (PaymentGatewayException $e) {
            throw $e;
        } catch (Throwable $e) {
            throw new PaymentGatewayException('حدث خطأ أثناء جلب طرق الدفع من فواتيرك.', previous: $e);
        }

        $body = $response->json();
        if ($response->failed() || ! is_array($body) || ($body['status'] ?? '') !== 'success' || ! is_array($body['data'] ?? null)) {
            $message = $response->unauthorized()
                ? 'مفتاح API غير صحيح أو لا يخص البيئة المختارة.'
                : 'تعذّر قراءة طرق الدفع من حساب فواتيرك. راجع تفعيل حسابك ومفتاح API.';

            throw new PaymentGatewayException($message, retryable: $response->serverError() || $response->status() === 429);
        }

        return array_values(array_filter(array_map(static function (mixed $method): ?array {
            if (! is_array($method)) {
                return null;
            }

            $id = (int) ($method['payment_method_id'] ?? $method['paymentId'] ?? $method['payment_id'] ?? 0);
            if ($id < 1) {
                return null;
            }

            return [
                'payment_id' => $id,
                'name_en' => (string) ($method['name_en'] ?? $method['name'] ?? ''),
                'name_ar' => (string) ($method['name_ar'] ?? ''),
                'redirect' => filter_var($method['redirect'] ?? false, FILTER_VALIDATE_BOOLEAN),
            ];
        }, $body['data'])));
    }

    /**
     * Create an invoice link that the customer can be redirected to.
     *
     * @param  array<string, mixed>  $config  resolved gateway config
     * @param  array<string, mixed>  $payload
     * @return array{url: string, invoice_id: int|string|null, invoice_key: string|null}
     *
     * @throws PaymentGatewayException
     */
    public function createInvoiceLink(array $config, array $payload): array
    {
        if ($this->isOAuthConfig($config)) {
            $payload['pay_load'] = $payload['pay_load'] ?? $payload['payLoad'] ?? null;
            unset($payload['payLoad']);
            $payload['list_style'] ??= 'h';

            try {
                $response = $this->authenticatedRequest($config)
                    ->acceptJson()
                    ->asJson()
                    ->timeout(self::TIMEOUT)
                    ->post($this->baseUrl($config).'/api/v3/createTransaction', $payload);
            } catch (ConnectionException $e) {
                throw new PaymentGatewayException('تعذّر الاتصال ببوابة الدفع، حاول مرة أخرى لاحقاً.', previous: $e, retryable: true);
            } catch (PaymentGatewayException $e) {
                throw $e;
            } catch (Throwable $e) {
                throw new PaymentGatewayException('خطأ في الاتصال ببوابة الدفع.', previous: $e);
            }

            $body = $response->json();
            if ($response->failed() || ! is_array($body) || ($body['status'] ?? '') !== 'success' || ! is_array($body['data'] ?? null)) {
                throw new PaymentGatewayException('فشلت فواتيرك في إنشاء رابط الدفع: '.(string) ($body['message'] ?? $response->reason()));
            }

            $data = $body['data'];
            return [
                'url' => (string) ($data['url'] ?? $data['short_url'] ?? $data['payment_data']['redirectTo'] ?? ''),
                'invoice_id' => $data['transaction_id'] ?? null,
                'invoice_key' => isset($data['intent_key']) ? (string) $data['intent_key'] : null,
            ];
        }

        $apiKey = (string) ($config['api_key'] ?? '');

        if ($apiKey === '') {
            throw new PaymentGatewayException('مفتاح API الخاص ببوابة الدفع غير مُعدّ بعد.');
        }

        try {
            $response = Http::withToken($apiKey)
                ->acceptJson()
                ->asJson()
                ->timeout(self::TIMEOUT)
                ->post($this->baseUrl($config).'/createInvoiceLink', $payload);
        } catch (ConnectionException $e) {
            throw new PaymentGatewayException('تعذّر الاتصال ببوابة الدفع، حاول مرة أخرى لاحقاً.', previous: $e);
        } catch (Throwable $e) {
            throw new PaymentGatewayException('خطأ في الاتصال ببوابة الدفع.', previous: $e);
        }

        return $this->parseInvoiceResponse($response);
    }

    /**
     * Validate a webhook payload using its hashKey (HMAC-SHA256 with the vendor/secret key).
     *
     * @param  array<string, mixed>  $data
     */
    public function verifyWebhookHash(array $data, string $secretKey): bool
    {
        if ($secretKey === '') {
            return false;
        }

        $isV3Transaction = isset($data['transaction_key'], $data['transaction_id']);
        $expected = (string) ($isV3Transaction ? ($data['transactionHashKey'] ?? $data['hashKey'] ?? '') : ($data['hashKey'] ?? ''));
        if ($expected === '') {
            return false;
        }

        if ($isV3Transaction) {
            $queryParam = 'TransactionId='.$data['transaction_id']
                .'&TransactionKey='.$data['transaction_key']
                .'&PaymentMethod='.($data['payment_method'] ?? '');
        } elseif (isset($data['invoice_id'])) {
            $queryParam = 'InvoiceId='.$data['invoice_id']
                .'&InvoiceKey='.($data['invoice_key'] ?? '')
                .'&PaymentMethod='.($data['payment_method'] ?? '');
        } else {
            $queryParam = 'referenceId='.($data['referenceId'] ?? '')
                .'&PaymentMethod='.($data['paymentMethod'] ?? '');
        }

        $hash = hash_hmac('sha256', $queryParam, $secretKey, false);

        return hash_equals($hash, $expected);
    }

    /**
     * Fetch the authoritative invoice data so webhooks can be checked against
     * the amount Fawaterk actually recorded, not only the callback payload.
     *
     * @param  array<string, mixed>  $config
     * @return array<string, mixed>
     *
     * @throws PaymentGatewayException
     */
    public function invoiceData(array $config, int|string $invoiceId): array
    {
        if ($this->isOAuthConfig($config)) {
            try {
                $response = $this->authenticatedRequest($config)
                    ->acceptJson()
                    ->asJson()
                    ->timeout(self::TIMEOUT)
                    ->post($this->baseUrl($config).'/api/v3/getTransactionData', ['intent_key' => (string) $invoiceId]);
            } catch (ConnectionException $e) {
                throw new PaymentGatewayException('تعذّر الاتصال ببوابة الدفع، حاول مرة أخرى لاحقاً.', previous: $e, retryable: true);
            } catch (PaymentGatewayException $e) {
                throw $e;
            }

            $body = $response->json();
            if ($response->failed() || ! is_array($body) || ($body['status'] ?? '') !== 'success' || ! is_array($body['data'] ?? null)) {
                throw new PaymentGatewayException('تعذّر التحقق من بيانات المعاملة لدى بوابة الدفع.', retryable: $response->serverError() || $response->status() === 429);
            }

            return $body['data'];
        }

        $apiKey = (string) ($config['api_key'] ?? '');
        if ($apiKey === '') {
            throw new PaymentGatewayException('مفتاح API الخاص ببوابة الدفع غير مُعدّ بعد.');
        }

        try {
            $response = Http::withToken($apiKey)
                ->acceptJson()
                ->timeout(self::TIMEOUT)
                ->get($this->baseUrl($config).'/api/v2/getInvoiceData/'.rawurlencode((string) $invoiceId));
        } catch (ConnectionException $e) {
            throw new PaymentGatewayException('تعذّر الاتصال ببوابة الدفع، حاول مرة أخرى لاحقاً.', previous: $e, retryable: true);
        }

        $body = $response->json();
        if ($response->failed() || ! is_array($body) || ($body['status'] ?? '') !== 'success' || ! is_array($body['data'] ?? null)) {
            throw new PaymentGatewayException('تعذّر التحقق من بيانات الفاتورة لدى بوابة الدفع.', retryable: $response->serverError() || $response->status() === 429);
        }

        return $body['data'];
    }

    /**
     * @param  array<string, mixed>  $config
     */
    private function baseUrl(array $config): string
    {
        return ($config['environment'] ?? 'test') === 'live'
            ? self::PRODUCTION_BASE_URL
            : self::STAGING_BASE_URL;
    }

    private function isOAuthConfig(array $config): bool
    {
        return ! empty($config['client_id']) && ! empty($config['client_secret']);
    }

    private function authenticatedRequest(array $config): \Illuminate\Http\Client\PendingRequest
    {
        if ($this->isOAuthConfig($config)) {
            try {
                $response = Http::acceptJson()
                    ->asJson()
                    ->timeout(self::TIMEOUT)
                    ->post($this->baseUrl($config).'/oauth/token', [
                        'grant_type' => 'client_credentials',
                        'client_id' => $config['client_id'],
                        'client_secret' => $config['client_secret'],
                    ]);
            } catch (ConnectionException $e) {
                throw new PaymentGatewayException('تعذّر الاتصال بخدمة تسجيل الدخول في فواتيرك.', previous: $e, retryable: true);
            }

            $token = $response->json('access_token');
            if ($response->failed() || ! is_string($token) || $token === '') {
                throw new PaymentGatewayException('بيانات Client ID أو Client Secret غير صحيحة، أو لا تخص البيئة المختارة.');
            }

            return Http::withToken($token);
        }

        $apiKey = (string) ($config['api_key'] ?? '');
        if ($apiKey === '') {
            throw new PaymentGatewayException('أدخل بيانات ربط فواتيرك أولاً.');
        }

        return Http::withToken($apiKey);
    }

    /**
     * @return array{url: string, invoice_id: int|string|null, invoice_key: string|null}
     *
     * @throws PaymentGatewayException
     */
    private function parseInvoiceResponse(Response $response): array
    {
        $body = $response->json();

        if (! is_array($body) || ($body['status'] ?? '') !== 'success') {
            $message = is_array($body)
                ? (string) ($body['message'] ?? ($body['errors'] ?? null) ? json_encode($body['errors']) : 'فشل إنشاء رابط الدفع.')
                : $response->reason();

            throw new PaymentGatewayException('بوابة الدفع رفضت الطلب: '.$message);
        }

        $data = is_array($body['data'] ?? null) ? $body['data'] : [];

        return [
            'url' => (string) ($data['url'] ?? ''),
            'invoice_id' => $data['invoiceId'] ?? null,
            'invoice_key' => isset($data['invoiceKey']) ? (string) $data['invoiceKey'] : null,
        ];
    }
}
