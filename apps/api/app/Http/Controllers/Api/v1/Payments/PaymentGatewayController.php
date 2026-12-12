<?php

namespace App\Http\Controllers\Api\v1\Payments;

use App\Http\Controllers\Controller;
use App\Services\Payments\Exceptions\PaymentGatewayException;
use App\Services\Payments\FawaterkService;
use App\Services\Payments\PaymentGatewayService;
use App\Services\Payments\PaymobService;
use App\Services\Payments\PayPalService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class PaymentGatewayController extends Controller
{
    public function __construct(
        private readonly PaymentGatewayService $gatewayService,
        private readonly PayPalService $paypalService,
        private readonly PaymobService $paymobService,
        private readonly FawaterkService $fawaterkService,
    ) {}

    /**
     * Get the tenant's payment gateway settings (masked).
     */
    public function show(Request $request): JsonResponse
    {
        $settings = $this->gatewayService->rawSettings(currentTenant());
        $payload = $this->gatewayService->publicPayload($settings);
        $payload['fawaterk']['webhook_url'] = rtrim($request->getSchemeAndHttpHost(), '/')
            .'/api/v1/payments/fawaterk/webhook_json';

        return response()->json([
            'data' => $payload,
        ]);
    }

    /** Retrieve the methods enabled on the connected Fawaterak merchant account. */
    public function fawaterkMethods(): JsonResponse
    {
        Gate::authorize('payment-gateway.manage');

        $config = $this->gatewayService->config(currentTenant(), 'fawaterk', false);
        if (! $config) {
            throw ValidationException::withMessages([
                'api_key' => ['احفظ مفتاح API الخاص بفواتيرك قبل جلب طرق الدفع.'],
            ]);
        }

        try {
            $methods = $this->fawaterkService->getPaymentMethods($config);
        } catch (PaymentGatewayException $exception) {
            throw ValidationException::withMessages([
                'api_key' => [$exception->getMessage()],
            ]);
        }

        return response()->json(['data' => $methods]);
    }

    public function available(): JsonResponse
    {
        return response()->json([
            'data' => $this->gatewayService->activeProviders(currentTenant()),
        ]);
    }

    /**
     * Update the tenant's payment gateway settings.
     */
    public function update(Request $request): JsonResponse
    {
        Gate::authorize('payment-gateway.manage');

        $provider = $request->validate([
            'provider' => ['required', 'string', 'in:fawaterk,paypal,paymob'],
        ])['provider'];

        $rules = [
            'environment' => ['sometimes', 'string', 'in:test,live'],
            'is_active' => ['sometimes', 'boolean'],
        ];
        if ($provider === 'paypal') {
            $rules['client_id'] = ['nullable', 'string', 'max:255'];
            $rules['client_secret'] = ['nullable', 'string', 'max:255'];
        } elseif ($provider === 'paymob') {
            $rules['api_key'] = ['nullable', 'string', 'max:2048'];
            $rules['hmac_secret'] = ['nullable', 'string', 'max:255'];
            $rules['integration_id'] = ['sometimes', 'integer', 'min:1'];
            $rules['iframe_id'] = ['sometimes', 'integer', 'min:1'];
        } else {
            $rules['api_key'] = ['nullable', 'string', 'max:2048'];
            $rules['client_id'] = ['nullable', 'string', 'max:255'];
            $rules['client_secret'] = ['nullable', 'string', 'max:2048'];
            // Accept old clients still sending this legacy value.
            $rules['secret_key'] = ['nullable', 'string', 'max:255'];
        }

        $validated = $request->validate($rules);
        $settings = $this->gatewayService->rawSettings(currentTenant());
        $currentGateway = $settings['gateways'][$provider] ?? [];
        $credentialKeys = match ($provider) {
            'paypal' => ['client_id', 'client_secret'],
            'paymob' => ['api_key', 'hmac_secret'],
            default => ['api_key', 'secret_key', 'client_id', 'client_secret'],
        };
        foreach ($credentialKeys as $key) {
            if (array_key_exists($key, $validated)
                && ($validated[$key] === null || trim((string) $validated[$key]) === '')) {
                unset($validated[$key]);
            }
        }
        $merged = array_merge($currentGateway, $validated);
        $fawaterkMethodsUnavailable = false;

        if ($provider === 'paypal' && ! empty($merged['is_active'])) {
            try {
                $this->paypalService->verifyCredentials([
                    'environment' => $merged['environment'] ?? 'test',
                    'client_id' => $merged['client_id'] ?? '',
                    'client_secret' => $merged['client_secret'] ?? '',
                ]);
            } catch (PaymentGatewayException $exception) {
                throw ValidationException::withMessages([
                    'client_id' => [$exception->getMessage()],
                ]);
            }
        }
        if ($provider === 'paymob' && ! empty($merged['is_active'])) {
            foreach (['api_key', 'hmac_secret', 'integration_id', 'iframe_id'] as $key) {
                if (empty($merged[$key])) {
                    throw ValidationException::withMessages([
                        $key => ['أكمل بيانات Paymob المطلوبة قبل تفعيل البوابة.'],
                    ]);
                }
            }
            try {
                $this->paymobService->verifyCredentials([
                    'api_key' => $merged['api_key'],
                ]);
            } catch (PaymentGatewayException $exception) {
                throw ValidationException::withMessages([
                    'api_key' => [$exception->getMessage()],
                ]);
            }
        }
        if ($provider === 'fawaterk' && ! empty($merged['is_active'])) {
            $hasOAuthCredentials = ! empty($merged['client_id']) && ! empty($merged['client_secret']);
            if (! $hasOAuthCredentials && empty($merged['api_key'])) {
                throw ValidationException::withMessages([
                    'api_key' => ['أدخل مفتاح API الخاص بفواتيرك قبل تفعيل البوابة.'],
                ]);
            }
            if ($hasOAuthCredentials && empty($merged['api_key'])) {
                throw ValidationException::withMessages([
                    'api_key' => ['أدخل Vendor API Key للتحقق من توقيع إشعارات الدفع.'],
                ]);
            }

            try {
                $methods = $this->fawaterkService->getPaymentMethods($merged);
            } catch (PaymentGatewayException $exception) {
                throw ValidationException::withMessages([
                    'client_id' => [$exception->getMessage()],
                ]);
            }

            if ($methods === []) {
                // Preserve valid credentials so the merchant can verify the
                // connection and retry after Fawaterk enables payment methods.
                // Never activate a gateway that cannot currently accept payments.
                $validated['is_active'] = false;
                $fawaterkMethodsUnavailable = true;
            }
        }

        $payload = $this->gatewayService->save(currentTenant(), $provider, $validated);

        return response()->json([
            'message' => $fawaterkMethodsUnavailable
                ? 'تم حفظ بيانات فواتيرك، لكن البوابة بقيت غير مفعّلة لعدم وجود طرق دفع مفعّلة للحساب.'
                : 'تم حفظ إعدادات بوابة الدفع بنجاح.',
            'data' => $payload,
        ]);
    }
}
