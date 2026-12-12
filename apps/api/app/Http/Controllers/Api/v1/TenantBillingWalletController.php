<?php

namespace App\Http\Controllers\Api\v1;

use App\Http\Controllers\Controller;
use App\Models\BillingWallet;
use App\Models\BillingWalletTransaction;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class TenantBillingWalletController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);
        $tenant = currentTenant();
        $membership = $request->user()->memberships()->where('tenant_id', $tenant->id)->first();

        abort_unless(
            $membership && $membership->roles()->whereIn('slug', ['tenant_owner', 'admin', 'tenant_admin'])->exists(),
            403,
            'Tenant admin access is required.',
        );

        $wallet = BillingWallet::query()->where('tenant_id', $tenant->id)->first();
        $transactions = BillingWalletTransaction::query()
            ->where('tenant_id', $tenant->id)
            ->latest('id')
            ->paginate($filters['per_page'] ?? 20);

        return response()->json([
            'wallet' => [
                'balance' => $wallet?->balance ?? '0.00',
                'currency' => $wallet?->currency ?? ($tenant->currency ?: 'EGP'),
            ],
            'transactions' => collect($transactions->items())->map(fn (BillingWalletTransaction $transaction): array => [
                'id' => $transaction->id,
                'type' => $transaction->type,
                'amount' => $transaction->amount,
                'balance_after' => $transaction->balance_after,
                'currency' => $transaction->currency,
                'reference' => $transaction->reference,
                'reason' => $transaction->reason,
                'created_at' => $transaction->created_at?->toIso8601String(),
            ]),
            'pagination' => [
                'current_page' => $transactions->currentPage(),
                'last_page' => $transactions->lastPage(),
                'total' => $transactions->total(),
            ],
        ]);
    }
}
