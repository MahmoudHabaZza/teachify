<?php

namespace App\Http\Controllers\Api\v1\Public;

use App\Http\Controllers\Controller;
use App\Models\Course;
use App\Models\Tenant;
use App\Models\TenantUser;
use App\Models\WalletPayment;
use App\Services\Commerce\CourseRegionalPricing;
use App\Services\Commerce\DirectCoursePaymentService;
use App\Services\Commerce\TenantCommerceFeatures;
use App\Services\Payments\Exceptions\PaymentGatewayException;
use App\Services\Payments\FawaterkService;
use App\Services\Payments\PaymentGatewayService;
use App\Services\Payments\PaymobService;
use App\Services\Payments\PayPalService;
use App\Services\Payments\TenantPaymentUrl;
use App\Support\CountryData;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class DirectCoursePaymentController extends Controller
{
    public function __construct(
        private readonly PaymentGatewayService $gatewayService,
        private readonly FawaterkService $fawaterkService,
        private readonly PaymobService $paymobService,
        private readonly PayPalService $paypalService,
        private readonly CourseRegionalPricing $regionalPricing,
        private readonly TenantPaymentUrl $paymentUrl,
        private readonly DirectCoursePaymentService $directCoursePaymentService,
    ) {}

    public function quote(Request $request, string $slug): JsonResponse
    {
        $tenant = currentTenant();
        abort_unless(
            ! app(TenantCommerceFeatures::class)->walletEnabled($tenant)
                && app(TenantCommerceFeatures::class)->regionalPricingEnabled($tenant),
            403,
            'الدفع المباشر غير مفعّل لهذه الأكاديمية.',
        );

        $student = currentTenantUser();
        abort_if(! $student, 401, 'يجب تسجيل الدخول أولاً.');
        abort_unless(
            $student->roles()->where('slug', 'student')->exists(),
            403,
            'هذه الميزة متاحة للطلاب فقط.',
        );

        $course = Course::query()
            ->where('tenant_id', $tenant->id)
            ->where('slug', $slug)
            ->where('status', 'published')
            ->where('visibility', 'public')
            ->firstOrFail();

        abort_if($course->pricing_type === 'free', 422, 'هذه الدورة مجانية ولا تحتاج إلى دفع.');

        $quote = $this->regionalPricing->price($tenant, $course, $request);
        $validated = $request->validate([
            'provider' => ['nullable', 'string', 'in:fawaterk,paypal,paymob'],
            'paypal_currency' => ['nullable', 'string', 'size:3'],
        ]);
        $data = [
            'amount' => $quote['amount'],
            'currency' => $quote['currency'],
            'country_code' => $quote['country_code'],
            'country_name' => CountryData::name($quote['country_code']),
        ];

        if (in_array(($validated['provider'] ?? null), ['paypal', 'paymob'], true)) {
            $provider = $validated['provider'];
            try {
                $config = $this->gatewayService->requireConfig($tenant, $provider);
                $gatewayAmount = $provider === 'paypal'
                    ? $this->paypalService->amountForPayment(
                        (string) $quote['amount'],
                        $quote['currency'],
                        strtoupper((string) ($validated['paypal_currency'] ?? 'USD')),
                    )
                    : $this->paymobService->amountForPayment((string) $quote['amount'], $quote['currency']);
            } catch (PaymentGatewayException $exception) {
                throw ValidationException::withMessages([
                    'payment' => [$exception->getMessage()],
                ]);
            } catch (\Throwable $exception) {
                $this->reportSafely($exception);

                throw ValidationException::withMessages([
                    'payment' => ['تعذر تحميل بيانات بوابة الدفع. حاول مرة أخرى لاحقاً.'],
                ]);
            }

            $data['gateway_amount'] = $gatewayAmount['amount'];
            $data['gateway_currency'] = $gatewayAmount['currency'];
            $data['gateway_environment'] = $config['environment'] ?? 'test';
            if ($provider === 'paypal') {
                $data['paypal_currencies'] = $this->paypalService->supportedCurrencies();
                $data['gateway_exchange_rate'] = $gatewayAmount['exchange_rate'];
            }
        }

        return response()->json([
            'data' => $data,
        ]);
    }

    public function create(Request $request, string $slug): JsonResponse
    {
        $tenant = currentTenant();
        abort_unless(
            ! app(TenantCommerceFeatures::class)->walletEnabled($tenant)
                && app(TenantCommerceFeatures::class)->regionalPricingEnabled($tenant),
            403,
            'الدفع المباشر غير مفعّل لهذه الأكاديمية.',
        );

        $student = currentTenantUser();
        abort_if(! $student, 401, 'يجب تسجيل الدخول أولاً.');
        abort_unless(
            $student->roles()->where('slug', 'student')->exists(),
            403,
            'هذه الميزة متاحة للطلاب فقط.',
        );

        $course = Course::query()
            ->where('tenant_id', $tenant->id)
            ->where('slug', $slug)
            ->where('status', 'published')
            ->where('visibility', 'public')
            ->firstOrFail();

        abort_if($course->pricing_type === 'free', 422, 'هذه الدورة مجانية ولا تحتاج إلى دفع.');
        $validated = $request->validate([
            'provider' => ['nullable', 'string', 'in:fawaterk,paypal,paymob'],
            'paypal_currency' => ['nullable', 'string', 'size:3'],
        ]);
        abort_if(
            $course->enrollments()->where('tenant_user_id', $student->id)->where('status', 'active')->exists(),
            409,
            'أنت مشترك بالفعل في هذه الدورة.',
        );

        $quote = $this->regionalPricing->price($tenant, $course, $request);
        abort_if($quote['amount'] <= 0, 422, 'سعر الدورة غير صالح للدفع.');

        try {
            $provider = $this->gatewayService->resolveProvider($tenant, $validated['provider'] ?? null);
            $config = $this->gatewayService->requireConfig($tenant, $provider);
            $paypalCurrency = strtoupper((string) ($validated['paypal_currency'] ?? 'USD'));
            if ($provider === 'paypal' && ! in_array($paypalCurrency, $this->paypalService->supportedCurrencies(), true)) {
                throw ValidationException::withMessages([
                    'paypal_currency' => ['عملة الدفع المختارة غير مدعومة من PayPal. اختر عملة أخرى.'],
                ]);
            }
            $quotedAmount = [
                'amount' => (string) $quote['amount'],
                'currency' => $quote['currency'],
            ];
            $gatewayAmount = match ($provider) {
                'paypal' => $this->paypalService->amountForPayment(
                    (string) $quote['amount'],
                    $quote['currency'],
                    $paypalCurrency,
                ),
                'paymob' => $this->paymobService->amountForPayment((string) $quote['amount'], $quote['currency']),
                default => $quotedAmount,
            };
        } catch (PaymentGatewayException $exception) {
            throw ValidationException::withMessages([
                'payment' => [$exception->getMessage()],
            ]);
        } catch (ValidationException $exception) {
            throw $exception;
        } catch (\Throwable $exception) {
            $this->reportSafely($exception);

            throw ValidationException::withMessages([
                'payment' => ['تعذر تجهيز بوابة الدفع. حاول مرة أخرى لاحقاً.'],
            ]);
        }
        $reference = 'COURSE-'.strtoupper(Str::random(16));
        $payment = WalletPayment::create([
            'tenant_id' => $tenant->id,
            'course_id' => $course->id,
            'wallet_id' => null,
            'tenant_user_id' => $student->id,
            'reference' => $reference,
            'payment_type' => 'course_purchase',
            'amount' => $quote['amount'],
            'currency' => $quote['currency'],
            'status' => WalletPayment::STATUS_PENDING,
            'provider' => $provider,
            'metadata' => [
                'course_slug' => $course->slug,
                'country_code' => $quote['country_code'],
                'requested_by_ip' => $request->ip(),
                ...($provider === 'fawaterk' ? [] : [
                    'gateway_amount' => $gatewayAmount['amount'],
                    'gateway_currency' => $gatewayAmount['currency'],
                ]),
            ],
        ]);

        $user = $student->user;
        $nameParts = array_values(array_filter(array_map('trim', explode(' ', (string) ($user?->name ?? $student->phone ?? '')))));
        $baseUrl = $this->paymentUrl->forTenant($tenant, $request);
        $resultUrl = $baseUrl.'/course-payment/result?reference='.urlencode($reference)
            .'&course='.urlencode($course->slug);

        try {
            if ($provider === 'paypal') {
                $paypalReturnUrl = $baseUrl.'/api/v1/payments/paypal/return?reference='.urlencode($reference);
                $paypalResult = $this->paypalService->createOrder(
                    $config,
                    $reference,
                    $gatewayAmount['amount'],
                    $gatewayAmount['currency'],
                    $course->title,
                    $paypalReturnUrl,
                    $baseUrl.'/api/v1/payments/paypal/cancel?reference='.urlencode($reference),
                );
                $result = [
                    'url' => $paypalResult['url'],
                    'invoice_id' => $paypalResult['order_id'],
                    'invoice_key' => null,
                ];
                $payment->update([
                    'metadata' => array_merge($payment->metadata ?? [], [
                        'paypal_amount' => $gatewayAmount['amount'],
                        'paypal_currency' => $gatewayAmount['currency'],
                        'paypal_exchange_rate' => $gatewayAmount['exchange_rate'],
                    ]),
                ]);
            } elseif ($provider === 'paymob') {
                $paymobResult = $this->paymobService->createPaymentLink(
                    $config,
                    $reference,
                    $gatewayAmount['amount'],
                    $gatewayAmount['currency'],
                    [
                        'first_name' => $nameParts[0] ?? 'Student',
                        'last_name' => $nameParts[1] ?? 'Teachify',
                        'email' => $user?->email ?? '',
                        'phone' => $student->phone ?? '',
                        'country' => $quote['country_code'],
                    ],
                    $baseUrl.'/api/v1/payments/paymob/webhook',
                    $baseUrl.'/api/v1/payments/paymob/return?reference='.urlencode($reference),
                );
                $result = [
                    'url' => $paymobResult['url'],
                    'invoice_id' => $paymobResult['order_id'],
                    'invoice_key' => null,
                ];
                $payment->update([
                    'provider_reference' => $paymobResult['transaction_id'] ?: null,
                ]);
            } else {
                $result = $this->fawaterkService->createInvoiceLink($config, [
                    'cartTotal' => $quote['amount'],
                    'currency' => $quote['currency'],
                    'customer' => [
                        'first_name' => $nameParts[0] ?? 'طالب',
                        'last_name' => $nameParts[1] ?? 'Teachify',
                        'email' => $user?->email,
                        'phone' => $student->phone,
                    ],
                    'cartItems' => [[
                        'name' => $course->title,
                        'price' => (string) $quote['amount'],
                        'quantity' => '1',
                    ]],
                    'sendEmail' => false,
                    'sendSMS' => false,
                    'payLoad' => ['reference' => $reference],
                    'redirectionUrls' => [
                        'successUrl' => $resultUrl.'&status=success',
                        'failUrl' => $resultUrl.'&status=failed',
                        'pendingUrl' => $resultUrl.'&status=pending',
                        'webhookUrl' => $baseUrl.'/api/v1/payments/fawaterk/webhook_json',
                    ],
                ]);
            }
        } catch (PaymentGatewayException $exception) {
            $payment->update([
                'status' => WalletPayment::STATUS_FAILED,
                'failure_reason' => $exception->getMessage(),
            ]);

            throw ValidationException::withMessages([
                'payment' => [$exception->getMessage()],
            ]);
        } catch (\Throwable $exception) {
            $this->reportSafely($exception);
            $payment->update([
                'status' => WalletPayment::STATUS_FAILED,
                'failure_reason' => 'Unexpected payment gateway error.',
            ]);

            throw ValidationException::withMessages([
                'payment' => ['تعذر إنشاء رابط الدفع، حاول مرة أخرى لاحقاً.'],
            ]);
        }

        if ($result['url'] === '') {
            $payment->update([
                'status' => WalletPayment::STATUS_FAILED,
                'failure_reason' => 'لم ترجع بوابة الدفع رابط دفع صالح.',
            ]);

            throw ValidationException::withMessages([
                'payment' => ['تعذر إنشاء رابط الدفع، حاول مرة أخرى.'],
            ]);
        }

        $payment->update([
            'provider_invoice_id' => $result['invoice_id'] !== null ? (string) $result['invoice_id'] : null,
            'provider_invoice_key' => $result['invoice_key'],
            'provider_payment_url' => $result['url'],
        ]);

        return response()->json([
            'message' => 'تم إنشاء رابط الدفع بنجاح.',
            'data' => [
                'reference' => $payment->reference,
                'payment_url' => $result['url'],
                'amount' => $quote['amount'],
                'currency' => $quote['currency'],
                'country_code' => $quote['country_code'],
                'gateway_amount' => $gatewayAmount['amount'],
                'gateway_currency' => $gatewayAmount['currency'],
                'gateway_exchange_rate' => $provider === 'paypal' ? $gatewayAmount['exchange_rate'] : null,
            ],
        ], 201);
    }

    public function status(string $reference): JsonResponse
    {
        $tenant = currentTenant();
        $student = app(TenantUser::class);
        abort_unless(
            $student->roles()->where('slug', 'student')->exists(),
            403,
            'هذه الميزة متاحة للطلاب فقط.',
        );

        $payment = WalletPayment::query()
            ->where('tenant_id', $tenant->id)
            ->where('tenant_user_id', $student->id)
            ->where('reference', $reference)
            ->where('payment_type', 'course_purchase')
            ->firstOrFail();

        // The webhook is the primary fulfillment path. Reconcile against the
        // gateway's authoritative transaction when a callback is delayed or
        // missed, so a paid student is never left waiting indefinitely.
        if ($payment->status === WalletPayment::STATUS_PENDING
            && $payment->provider === 'fawaterk'
            && $payment->provider_invoice_key !== null) {
            $this->reconcileFawaterkPayment($tenant, $payment);
            $payment->refresh();
        }

        return response()->json([
            'data' => [
                'reference' => $payment->reference,
                'status' => $payment->status,
                'amount' => (float) $payment->amount,
                'currency' => $payment->currency,
                'failure_reason' => $payment->failure_reason,
                'paid_at' => $payment->paid_at?->toIso8601String(),
                'course_slug' => $payment->metadata['course_slug'] ?? null,
            ],
        ]);
    }

    /**
     * Verify a pending Fawaterk v3 transaction against authoritative gateway
     * data and complete the enrollment only when the amount, currency and
     * reference all match and Fawaterk reports the transaction as paid.
     */
    private function reconcileFawaterkPayment(Tenant $tenant, WalletPayment $payment): void
    {
        try {
            $config = $this->gatewayService->requireConfig($tenant, 'fawaterk');
            $data = $this->fawaterkService->invoiceData($config, $payment->provider_invoice_key);
        } catch (\Throwable) {
            // Transient gateway failure: keep waiting for the webhook.
            return;
        }

        $amount = $data['total'] ?? $data['paidAmount'] ?? $data['amount'] ?? $data['invoice_amount'] ?? null;
        $currency = strtoupper(trim((string) ($data['currency'] ?? $data['paidCurrency'] ?? '')));
        if ($currency === 'SR') {
            $currency = 'SAR';
        }
        $expectedCurrency = strtoupper(trim((string) $payment->currency));
        if ($expectedCurrency === 'SR') {
            $expectedCurrency = 'SAR';
        }

        $rawPayload = $data['pay_load'] ?? null;
        $embeddedReference = null;
        if (is_string($rawPayload) && $rawPayload !== '') {
            $decoded = json_decode($rawPayload, true);
            if (is_array($decoded)) {
                $embeddedReference = $decoded['reference'] ?? $decoded['merchant_reference'] ?? $decoded['merchantReference'] ?? null;
            }
        } elseif (is_array($rawPayload)) {
            $embeddedReference = $rawPayload['reference'] ?? $rawPayload['merchant_reference'] ?? $rawPayload['merchantReference'] ?? null;
        }

        if (! is_numeric($amount)
            || abs((float) $amount - (float) $payment->amount) > 0.01
            || $currency === ''
            || $currency !== $expectedCurrency
            || (is_string($embeddedReference) && $embeddedReference !== '' && $embeddedReference !== $payment->reference)) {
            return;
        }

        if (array_key_exists('paid', $data) && filter_var($data['paid'], FILTER_VALIDATE_BOOLEAN)) {
            $this->directCoursePaymentService->complete($tenant, $payment);

            return;
        }

        $statusText = strtolower((string) ($data['status_text'] ?? $data['status'] ?? ''));
        if (in_array($statusText, ['failed', 'cancelled', 'expired', 'declined'], true)) {
            $payment->update([
                'status' => WalletPayment::STATUS_FAILED,
                'failure_reason' => 'تم رفض الدفع أو انتهت صلاحيته.',
            ]);
        }
    }

    /**
     * Report a gateway failure without letting a broken log channel turn a
     * handled payment error into a generic 500 response.
     */
    private function reportSafely(\Throwable $exception): void
    {
        try {
            report($exception);
        } catch (\Throwable) {
            // The validation response above is more useful to the student than
            // an opaque server error caused by an unwritable log file.
        }
    }
}
