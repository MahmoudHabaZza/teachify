<?php

namespace App\Http\Controllers\Api\v1\Platform;

use App\Http\Controllers\Controller;
use App\Models\BillingWallet;
use App\Models\BillingWalletTransaction;
use App\Models\Tenant;
use App\Services\Billing\BillingWalletService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class BillingWalletController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'q' => ['nullable', 'string', 'max:160'],
            'per_page' => ['nullable', 'integer', 'min:10', 'max:100'],
            'page' => ['nullable', 'integer', 'min:1'],
        ]);

        $query = Tenant::withoutGlobalScopes()
            ->leftJoin('billing_wallets', 'billing_wallets.tenant_id', '=', 'tenants.id')
            ->select([
                'tenants.id', 'tenants.name', 'tenants.slug', 'tenants.status', 'tenants.currency',
                'billing_wallets.id as wallet_id', 'billing_wallets.balance', 'billing_wallets.currency as wallet_currency',
            ])
            ->orderBy('tenants.name');

        if (! empty($filters['q'])) {
            $term = trim($filters['q']);
            $query->where(fn ($builder) => $builder->where('tenants.name', 'like', "%{$term}%")
                ->orWhere('tenants.slug', 'like', "%{$term}%"));
        }

        $tenants = $query->paginate($filters['per_page'] ?? 50);

        return response()->json([
            'data' => collect($tenants->items())->map(fn ($tenant): array => [
                'id' => (int) $tenant->id,
                'name' => $tenant->name,
                'slug' => $tenant->slug,
                'status' => $tenant->status,
                'balance' => $tenant->balance ?? '0.00',
                'currency' => $tenant->wallet_currency ?? $tenant->currency ?? 'EGP',
                'wallet_id' => $tenant->wallet_id ? (int) $tenant->wallet_id : null,
            ]),
            'pagination' => [
                'current_page' => $tenants->currentPage(),
                'last_page' => $tenants->lastPage(),
                'total' => $tenants->total(),
            ],
        ]);
    }

    public function transactions(Request $request, Tenant $tenant): JsonResponse
    {
        $filters = $request->validate([
            'per_page' => ['nullable', 'integer', 'min:10', 'max:100'],
            'page' => ['nullable', 'integer', 'min:1'],
        ]);
        $wallet = BillingWallet::withoutGlobalScopes()->where('tenant_id', $tenant->id)->first();
        $query = BillingWalletTransaction::withoutGlobalScopes()
            ->where('tenant_id', $tenant->id)
            ->with('creator:id,name,email')
            ->latest('id');
        $transactions = $query->paginate($filters['per_page'] ?? 50);

        return response()->json([
            'tenant' => ['id' => $tenant->id, 'name' => $tenant->name],
            'wallet' => ['balance' => $wallet?->balance ?? '0.00', 'currency' => $wallet?->currency ?? $tenant->currency ?? 'EGP'],
            'data' => collect($transactions->items())->map(fn (BillingWalletTransaction $transaction): array => [
                'id' => $transaction->id,
                'type' => $transaction->type,
                'amount' => $transaction->amount,
                'balance_after' => $transaction->balance_after,
                'currency' => $transaction->currency,
                'reference' => $transaction->reference,
                'reason' => $transaction->reason,
                'created_by' => $transaction->creator?->name,
                'created_at' => $transaction->created_at?->toIso8601String(),
            ]),
            'pagination' => [
                'current_page' => $transactions->currentPage(),
                'last_page' => $transactions->lastPage(),
                'total' => $transactions->total(),
            ],
        ]);
    }

    public function allocate(Request $request, Tenant $tenant, BillingWalletService $wallets): JsonResponse
    {
        $data = $request->validate([
            'amount' => ['required', 'string', 'regex:/^(?=.*[1-9])\d{1,16}(?:\.\d{1,2})?$/'],
            'direction' => ['required', 'in:credit,debit'],
            'reason' => ['required', 'string', 'min:4', 'max:2000'],
            'note' => ['nullable', 'string', 'max:500'],
            'reference' => ['nullable', 'string', 'max:100', Rule::unique('billing_wallet_transactions', 'reference')->where('tenant_id', $tenant->id)],
            'idempotency_key' => ['required', 'string', 'max:100'],
        ]);

        $result = $wallets->allocate(
            $tenant,
            $request->user(),
            $data['amount'],
            $data['direction'],
            $data['reason'],
            $data['idempotency_key'],
            $data['reference'] ?? null,
            $data['note'] ?? null,
        );

        DB::table('billing_payment_audits')->insert(['actor_id' => $request->user()->id, 'tenant_id' => $tenant->id, 'action' => 'manual_allocation', 'subject_type' => 'wallet_transaction', 'subject_id' => (string) $result['transaction']->id, 'data' => json_encode(['amount' => $result['transaction']->amount, 'reason' => $data['reason'], 'note' => $data['note'] ?? null], JSON_THROW_ON_ERROR), 'created_at' => now()]);

        return response()->json([
            'message' => $result['already_applied'] ? 'Allocation was already applied.' : 'Manual allocation recorded.',
            'already_applied' => $result['already_applied'],
            'wallet' => ['balance' => $result['wallet']->balance, 'currency' => $result['wallet']->currency],
            'transaction' => [
                'id' => $result['transaction']->id,
                'amount' => $result['transaction']->amount,
                'balance_after' => $result['transaction']->balance_after,
                'reference' => $result['transaction']->reference,
                'type' => $result['transaction']->type,
            ],
        ], $result['already_applied'] ? 200 : 201);
    }
}
