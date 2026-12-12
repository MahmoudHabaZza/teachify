<?php

namespace App\Http\Controllers\Api\v1\Payments;

use App\Http\Controllers\Controller;
use App\Models\WalletPayment;
use App\Support\Pagination;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Tenant-wide, read-only ledger of every gateway payment.
 *
 * Both course purchases and wallet top-ups are stored in `wallet_payments`,
 * so this controller is the single source of truth for the payment log.
 */
class PaymentLogController extends Controller
{
    private const STATUSES = [
        WalletPayment::STATUS_PENDING,
        WalletPayment::STATUS_PAID,
        WalletPayment::STATUS_FAILED,
        WalletPayment::STATUS_EXPIRED,
    ];

    private const PAYMENT_TYPES = ['course_purchase', 'wallet_topup'];

    private const PROVIDERS = ['fawaterk', 'paymob', 'paypal'];

    private const SORTS = ['newest', 'oldest', 'amount_desc', 'amount_asc'];

    private const RELATIONS = [
        'tenantUser:id,tenant_id,user_id,first_name,last_name,phone',
        'tenantUser.user:id,name,email',
        'course:id,title,slug',
    ];

    /** Maximum number of rows exported in one CSV file. */
    private const EXPORT_LIMIT = 5000;

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('payments.view');

        $filters = $this->validateFilters($request);
        $query = $this->baseQuery();
        $this->applyFilters($query, $filters);

        $summary = $this->summary((clone $query));

        $payments = (clone $query)
            ->with(self::RELATIONS)
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate(Pagination::perPage($request->input('per_page'), 20));

        $payments->setCollection(
            $payments->getCollection()->map(fn (WalletPayment $payment): array => $this->payload($payment)),
        );

        return response()->json([
            'data' => $payments->items(),
            'total' => $payments->total(),
            'per_page' => $payments->perPage(),
            'current_page' => $payments->currentPage(),
            'last_page' => $payments->lastPage(),
            'summary' => $summary,
        ])->header('Cache-Control', 'no-store');
    }

    public function show(WalletPayment $paymentLog): JsonResponse
    {
        Gate::authorize('payments.view');

        abort_unless($paymentLog->tenant_id === currentTenant()->id, 404);

        $paymentLog->load([
            'tenantUser:id,tenant_id,user_id,first_name,last_name,phone',
            'tenantUser.user:id,name,email',
            'course:id,title,slug',
            'transactions:id,wallet_payment_id,type,amount,description,created_at',
        ]);

        return response()->json([
            'data' => $this->payload($paymentLog, true),
        ])->header('Cache-Control', 'no-store');
    }

    public function export(Request $request): StreamedResponse
    {
        Gate::authorize('payments.view');

        $filters = $this->validateFilters($request);
        $query = $this->baseQuery();
        $this->applyFilters($query, $filters);

        $payments = $query
            ->with(self::RELATIONS)
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit(self::EXPORT_LIMIT)
            ->get();

        $headers = [
            'Content-Type' => 'text/csv; charset=utf-8',
            'Content-Disposition' => 'attachment; filename="payment-logs_'.now()->format('Y-m-d').'.csv"',
            'Cache-Control' => 'no-store',
        ];

        $callback = function () use ($payments): void {
            $handle = fopen('php://output', 'wb');
            fwrite($handle, "\xEF\xBB\xBF");

            fputcsv($handle, [
                'Reference', 'Date', 'Paid At', 'Customer', 'Email', 'Phone',
                'Type', 'Course', 'Provider', 'Provider Reference', 'Amount',
                'Currency', 'Status', 'Failure Reason',
            ]);

            foreach ($payments as $payment) {
                fputcsv($handle, [
                    $payment->reference,
                    $payment->created_at?->toIso8601String(),
                    $payment->paid_at?->toIso8601String(),
                    $this->customerName($payment),
                    $payment->tenantUser?->user?->email,
                    $payment->tenantUser?->phone,
                    $payment->payment_type,
                    $payment->course?->title,
                    $payment->provider,
                    $payment->provider_reference ?? $payment->provider_invoice_id,
                    (float) $payment->amount,
                    $payment->currency,
                    $payment->status,
                    $payment->failure_reason,
                ]);
            }

            fclose($handle);
        };

        return new StreamedResponse($callback, 200, $headers);
    }

    /**
     * @return \Illuminate\Database\Eloquent\Builder<WalletPayment>
     */
    private function baseQuery()
    {
        return WalletPayment::query()
            ->where('tenant_id', currentTenant()->id);
    }

    /**
     * @param  \Illuminate\Database\Eloquent\Builder<WalletPayment>  $query
     * @param  array<string, mixed>  $filters
     */
    private function applyFilters($query, array $filters): void
    {
        if (! empty($filters['status']) && $filters['status'] !== 'all') {
            $query->where('status', $filters['status']);
        }

        if (! empty($filters['provider']) && $filters['provider'] !== 'all') {
            $query->where('provider', $filters['provider']);
        }

        if (! empty($filters['payment_type']) && $filters['payment_type'] !== 'all') {
            $query->where('payment_type', $filters['payment_type']);
        }

        if (! empty($filters['date_from'])) {
            $query->whereDate('created_at', '>=', $filters['date_from']);
        }

        if (! empty($filters['date_to'])) {
            $query->whereDate('created_at', '<=', $filters['date_to']);
        }

        if (isset($filters['min_amount']) && $filters['min_amount'] !== '') {
            $query->where('amount', '>=', (float) $filters['min_amount']);
        }

        if (isset($filters['max_amount']) && $filters['max_amount'] !== '') {
            $query->where('amount', '<=', (float) $filters['max_amount']);
        }

        if (! empty($filters['search'])) {
            $search = '%'.$filters['search'].'%';

            $query->where(function ($q) use ($search): void {
                $q->where('reference', 'like', $search)
                    ->orWhere('provider_reference', 'like', $search)
                    ->orWhere('provider_invoice_id', 'like', $search)
                    ->orWhereHas('tenantUser', function ($memberQuery) use ($search): void {
                        $memberQuery->where('first_name', 'like', $search)
                            ->orWhere('last_name', 'like', $search)
                            ->orWhere('phone', 'like', $search)
                            ->orWhereHas('user', function ($userQuery) use ($search): void {
                                $userQuery->where('name', 'like', $search)
                                    ->orWhere('email', 'like', $search);
                            });
                    })
                    ->orWhereHas('course', function ($courseQuery) use ($search): void {
                        $courseQuery->where('title', 'like', $search)
                            ->orWhere('slug', 'like', $search);
                    });
            });
        }

        if (isset($filters['sort']) && $filters['sort'] !== 'newest') {
            match ($filters['sort']) {
                'oldest' => $query->orderBy('created_at')->orderBy('id'),
                'amount_desc' => $query->orderByDesc('amount')->orderByDesc('created_at'),
                'amount_asc' => $query->orderBy('amount')->orderByDesc('created_at'),
                default => null,
            };
        }
    }

    /**
     * @return array<string, mixed>
     */
    private function validateFilters(Request $request): array
    {
        return $request->validate([
            'search' => ['sometimes', 'nullable', 'string', 'max:120'],
            'status' => ['sometimes', 'nullable', Rule::in(array_merge(['all'], self::STATUSES))],
            'provider' => ['sometimes', 'nullable', Rule::in(array_merge(['all'], self::PROVIDERS))],
            'payment_type' => ['sometimes', 'nullable', Rule::in(array_merge(['all'], self::PAYMENT_TYPES))],
            'date_from' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'date_to' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'min_amount' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'max_amount' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'sort' => ['sometimes', 'nullable', Rule::in(self::SORTS)],
            'per_page' => ['sometimes', 'integer'],
        ]);
    }

    /**
     * Aggregate stats are computed from the same filters as the list, so the
     * metric cards always describe exactly what the table is showing.
     *
     * @param  \Illuminate\Database\Eloquent\Builder<WalletPayment>  $query
     * @return array<string, int|float>
     */
    private function summary($query): array
    {
        $row = (clone $query)
            ->selectRaw(
                'COUNT(*) as total_payments,
                COALESCE(SUM(CASE WHEN status = ? THEN 1 ELSE 0 END), 0) as paid_payments,
                COALESCE(SUM(CASE WHEN status = ? THEN 1 ELSE 0 END), 0) as pending_payments,
                COALESCE(SUM(CASE WHEN status = ? THEN 1 ELSE 0 END), 0) as failed_payments,
                COALESCE(SUM(CASE WHEN status = ? THEN 1 ELSE 0 END), 0) as expired_payments,
                COALESCE(SUM(CASE WHEN status = ? THEN amount ELSE 0 END), 0) as paid_amount,
                COALESCE(SUM(CASE WHEN status = ? THEN amount ELSE 0 END), 0) as pending_amount,
                COALESCE(SUM(CASE WHEN status = ? AND payment_type = ? THEN amount ELSE 0 END), 0) as course_amount,
                COALESCE(SUM(CASE WHEN status = ? AND payment_type = ? THEN amount ELSE 0 END), 0) as topup_amount',
                [
                    WalletPayment::STATUS_PAID,
                    WalletPayment::STATUS_PENDING,
                    WalletPayment::STATUS_FAILED,
                    WalletPayment::STATUS_EXPIRED,
                    WalletPayment::STATUS_PAID,
                    WalletPayment::STATUS_PENDING,
                    WalletPayment::STATUS_PAID, 'course_purchase',
                    WalletPayment::STATUS_PAID, 'wallet_topup',
                ],
            )
            ->first();

        $total = (int) ($row->total_payments ?? 0);
        $paid = (int) ($row->paid_payments ?? 0);

        return [
            'total_payments' => $total,
            'paid_payments' => $paid,
            'pending_payments' => (int) ($row->pending_payments ?? 0),
            'failed_payments' => (int) ($row->failed_payments ?? 0),
            'expired_payments' => (int) ($row->expired_payments ?? 0),
            'paid_amount' => (float) ($row->paid_amount ?? 0),
            'pending_amount' => (float) ($row->pending_amount ?? 0),
            'course_amount' => (float) ($row->course_amount ?? 0),
            'topup_amount' => (float) ($row->topup_amount ?? 0),
            'success_rate' => $total > 0 ? round($paid / $total * 100, 1) : 0.0,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function payload(WalletPayment $payment, bool $detailed = false): array
    {
        $payload = [
            'id' => $payment->id,
            'reference' => $payment->reference,
            'amount' => (float) $payment->amount,
            'currency' => $payment->currency,
            'status' => $payment->status,
            'provider' => $payment->provider,
            'payment_type' => $payment->payment_type,
            'provider_reference' => $payment->provider_reference,
            'provider_invoice_id' => $payment->provider_invoice_id,
            'failure_reason' => $payment->failure_reason,
            'paid_at' => $payment->paid_at?->toIso8601String(),
            'created_at' => $payment->created_at?->toIso8601String(),
            'updated_at' => $payment->updated_at?->toIso8601String(),
            'customer' => [
                'id' => $payment->tenantUser?->id,
                'name' => $this->customerName($payment),
                'email' => $payment->tenantUser?->user?->email,
                'phone' => $payment->tenantUser?->phone,
            ],
            'course' => $payment->course ? [
                'id' => $payment->course->id,
                'title' => $payment->course->title,
                'slug' => $payment->course->slug,
            ] : null,
        ];

        if ($detailed) {
            $payload['metadata'] = $payment->metadata ?? [];
            $payload['transactions'] = $payment->transactions->map(fn ($transaction): array => [
                'id' => $transaction->id,
                'type' => $transaction->type,
                'amount' => (float) $transaction->amount,
                'description' => $transaction->description,
                'created_at' => $transaction->created_at?->toIso8601String(),
            ])->all();
        }

        return $payload;
    }

    private function customerName(WalletPayment $payment): string
    {
        $name = trim(($payment->tenantUser?->first_name ?? '').' '.($payment->tenantUser?->last_name ?? ''));

        return $name !== '' ? $name : (string) ($payment->tenantUser?->user?->name ?? '');
    }
}
