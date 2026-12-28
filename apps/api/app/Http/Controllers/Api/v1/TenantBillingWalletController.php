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

        $balance = (float) ($wallet?->balance ?? '0.00');
        $currency = $wallet?->currency ?? ($tenant->currency ?: 'EGP');
        $threshold = app(\App\Services\Billing\BunnyPrepaidNotificationService::class)->thresholdUsd($tenant);
        $isBunnyWallet = $currency === 'USD' && (
            \Illuminate\Support\Facades\DB::table('bunny_prepaid_allocations')->where('tenant_id', $tenant->id)->exists()
            || \Illuminate\Support\Facades\DB::table('billing_alerts')->where('tenant_id', $tenant->id)
                ->whereIn('alert_type', ['bunny_prepaid_low_balance', 'bunny_prepaid_exhausted'])->whereNull('resolved_at')->exists()
        );
        $serviceState = ! $isBunnyWallet ? 'none' : ($balance <= 0 ? 'paused' : ($balance <= (float) $threshold ? 'low' : 'active'));
        $lastSyncAt = BillingWalletTransaction::query()
            ->where('tenant_id', $tenant->id)->where('type', 'usage_charge')->where('currency', 'USD')
            ->where('reference', 'like', 'BUNNY-%')->max('created_at');
        $shortfallUsd = number_format((float) BillingWalletTransaction::query()
            ->where('tenant_id', $tenant->id)->where('type', 'usage_charge')->where('currency', 'USD')
            ->where('reference', 'like', 'BUNNY-%')->get(['meta'])
            ->sum(fn (BillingWalletTransaction $tx): float => (float) (json_decode((string) $tx->meta, true)['shortfall_usd'] ?? 0)), 2, '.', '');

        return response()->json([
            'wallet' => [
                'balance' => $wallet?->balance ?? '0.00',
                'currency' => $currency,
            ],
            'bunny_prepaid' => [
                'service_state' => $serviceState,
                'service_paused' => $serviceState === 'paused',
                'remaining_usd' => number_format($balance, 2, '.', ''),
                'low_balance_threshold_usd' => $threshold,
                'shortfall_usd' => $shortfallUsd,
                'last_charge_sync_at' => $lastSyncAt,
                'message' => $serviceState === 'paused'
                    ? __('billing.bunny_prepaid_paused', ['amount' => number_format($balance, 2, '.', '')])
                    : ($serviceState === 'low'
                        ? __('billing.bunny_prepaid_low', ['amount' => number_format($balance, 2, '.', ''), 'threshold' => $threshold])
                        : null),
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
