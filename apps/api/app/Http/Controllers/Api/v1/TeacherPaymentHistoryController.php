<?php

namespace App\Http\Controllers\Api\v1;

use App\Http\Controllers\Controller;
use App\Models\WalletPayment;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class TeacherPaymentHistoryController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'q' => ['nullable', 'string', 'max:160'],
            'status' => ['nullable', 'string', 'in:all,pending,paid,failed,expired'],
            'type' => ['nullable', 'string', 'in:all,wallet_topup,course_purchase'],
            'provider' => ['nullable', 'string', 'in:all,fawaterk,paymob,paypal'],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date', 'after_or_equal:from'],
            'per_page' => ['nullable', 'integer', 'min:10', 'max:100'],
        ]);

        $tenantId = currentTenant()->id;
        $baseQuery = WalletPayment::query()
            ->where('tenant_id', $tenantId);

        if (! empty($filters['type']) && $filters['type'] !== 'all') {
            $baseQuery->where('payment_type', $filters['type']);
        }
        if (! empty($filters['provider']) && $filters['provider'] !== 'all') {
            $baseQuery->where('provider', $filters['provider']);
        }
        if (! empty($filters['from'])) {
            $baseQuery->whereDate('created_at', '>=', $filters['from']);
        }
        if (! empty($filters['to'])) {
            $baseQuery->whereDate('created_at', '<=', $filters['to']);
        }
        if (! empty($filters['q'])) {
            $term = trim($filters['q']);
            $baseQuery->where(function ($query) use ($term): void {
                $query->where('reference', 'like', "%{$term}%")
                    ->orWhere('provider_reference', 'like', "%{$term}%")
                    ->orWhereHas('tenantUser', function ($tenantUserQuery) use ($term): void {
                        $tenantUserQuery->where('phone', 'like', "%{$term}%")
                            ->orWhereHas('user', function ($userQuery) use ($term): void {
                                $userQuery->where('name', 'like', "%{$term}%")
                                    ->orWhere('email', 'like', "%{$term}%");
                            });
                    })
                    ->orWhereHas('course', fn ($courseQuery) => $courseQuery->where('title', 'like', "%{$term}%"));
            });
        }

        $summaryRows = (clone $baseQuery)
            ->reorder()
            ->selectRaw('status, currency, COUNT(*) as count, SUM(amount) as amount_total')
            ->groupBy('status', 'currency')
            ->get()
            ->groupBy('status');
        $statusSummary = $summaryRows->map(fn ($rows) => [
            'count' => $rows->sum('count'),
        ]);

        $query = clone $baseQuery;
        $query->with([
            'tenantUser.user:id,name,email',
            'course:id,title',
        ]);
        if (! empty($filters['status']) && $filters['status'] !== 'all') {
            $query->where('status', $filters['status']);
        }

        $payments = $query
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate($filters['per_page'] ?? 20)
            ->withQueryString();

        return response()->json([
            'data' => collect($payments->items())->map(fn (WalletPayment $payment): array => [
                'id' => $payment->id,
                'reference' => $payment->reference,
                'provider_reference' => $payment->provider_reference,
                'student_name' => $payment->tenantUser?->user?->name,
                'student_email' => $payment->tenantUser?->user?->email,
                'student_phone' => $payment->tenantUser?->phone,
                'payment_type' => $payment->payment_type,
                'course_title' => $payment->course?->title,
                'amount' => (string) $payment->amount,
                'currency' => $payment->currency,
                'provider' => $payment->provider,
                'status' => $payment->status,
                'failure_reason' => $payment->failure_reason,
                'paid_at' => $payment->paid_at?->toIso8601String(),
                'created_at' => $payment->created_at?->toIso8601String(),
            ])->values(),
            'pagination' => [
                'current_page' => $payments->currentPage(),
                'last_page' => $payments->lastPage(),
                'per_page' => $payments->perPage(),
                'total' => $payments->total(),
            ],
            'summary' => [
                'total' => $summaryRows->sum('count'),
                'paid' => (int) ($statusSummary->get(WalletPayment::STATUS_PAID)['count'] ?? 0),
                'pending' => (int) ($statusSummary->get(WalletPayment::STATUS_PENDING)['count'] ?? 0),
                'failed' => (int) ($statusSummary->get(WalletPayment::STATUS_FAILED)['count'] ?? 0)
                    + (int) ($statusSummary->get(WalletPayment::STATUS_EXPIRED)['count'] ?? 0),
                'paid_amounts' => $summaryRows->get(WalletPayment::STATUS_PAID, collect())
                    ->map(fn ($row): array => [
                        'currency' => $row->currency,
                        'amount' => (string) $row->amount_total,
                    ])->values(),
            ],
        ]);
    }
}
