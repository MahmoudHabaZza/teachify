<?php

namespace App\Http\Controllers\Api\v1;

use App\Http\Controllers\Controller;
use App\Models\Tenant;
use App\Models\User;
use App\Services\Billing\BillingManualTopupService;
use App\Services\Billing\BillingMethodSettingsService;
use App\Services\Billing\BillingVoucherService;
use App\Services\Billing\BillingWalletService;
use App\Services\Billing\BunnyPrepaidNotificationService;
use App\Services\Billing\BunnyPrepaidWalletService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Tenant-scoped view and recharge flows for the Bunny prepaid USD wallet.
 * Credits can never exceed the live Bunny master balance and are always
 * recorded in bunny_prepaid_allocations so the platform ledger stays exact.
 */
class TenantBunnyWalletController extends Controller
{
    public function __construct(
        private readonly BunnyPrepaidWalletService $prepaid,
        private readonly BillingWalletService $wallets,
        private readonly BillingVoucherService $vouchers,
        private readonly BillingMethodSettingsService $methods,
        private readonly BunnyPrepaidNotificationService $notifications,
    ) {}

    public function show(Request $request): JsonResponse
    {
        $tenant = currentTenant();
        $this->authorizeTenantAdmin($request->user(), $tenant);

        $wallet = $this->wallets->wallet($tenant);
        $allocations = DB::table('bunny_prepaid_allocations')->where('tenant_id', $tenant->id);
        $allocatedUsd = (string) ($allocations->sum('amount_usd') ?: '0.00');
        $consumedUsd = (string) ($allocations->sum('consumed_usd') ?: '0.00');
        $lastSyncAt = $allocations->max('updated_at');

        $bunnyAccount = null;
        $availableUsd = '0.00';
        $monthChargesUsd = '0.00';
        $bunnyError = null;
        try {
            $snapshot = $this->prepaid->snapshot();
            $bunnyAccount = $snapshot['bunny_account'];
            $availableUsd = (string) ($snapshot['totals']['available_to_allocate_usd'] ?? '0.00');
            $monthChargesUsd = (string) ($bunnyAccount['this_month_charges_usd'] ?? '0.00');
            $own = collect($snapshot['tenants'] ?? [])->firstWhere('tenant_id', $tenant->id);
            if ($own) {
                $allocatedUsd = (string) ($own['allocated_usd'] ?? $allocatedUsd);
                $consumedUsd = (string) ($own['consumed_usd'] ?? $consumedUsd);
            }
        } catch (Throwable $exception) {
            $bunnyError = 'Live Bunny billing is temporarily unavailable.';
        }

        $transactions = DB::table('billing_wallet_transactions')
            ->where('tenant_id', $tenant->id)
            ->where('currency', 'USD')
            ->latest('id')
            ->limit(50)
            ->get(['id', 'type', 'amount', 'balance_after', 'currency', 'reference', 'reason', 'created_by', 'created_at']);

        $alert = DB::table('billing_alerts')
            ->where('tenant_id', $tenant->id)
            ->whereNull('resolved_at')
            ->where('severity', 'critical')
            ->latest('id')
            ->first();
        if (! $alert) {
            $alert = DB::table('billing_alerts')
                ->where('tenant_id', $tenant->id)
                ->whereNull('resolved_at')
                ->where('alert_type', 'wallet_low_balance')
                ->latest('id')
                ->first();
        }

        $balance = (string) $wallet->balance;
        $billing = data_get($tenant->settings_json, 'billing', []);
        $isBunnyPrepaid = DB::table('bunny_prepaid_allocations')->where('tenant_id', $tenant->id)->exists();
        $threshold = (string) ($billing['low_balance_threshold'] ?? ($isBunnyPrepaid ? config('billing.bunny_prepaid.low_balance_threshold_usd', '2.00') : '0.00'));
        $paused = $isBunnyPrepaid && bccomp($balance, '0.00', 2) <= 0;

        return response()->json([
            'wallet' => [
                'balance' => $balance,
                'currency' => $wallet->currency,
                'low_balance_threshold_usd' => $threshold,
                'is_low' => bccomp($balance, $threshold, 2) < 0,
                'is_exhausted' => bccomp($balance, '0.00', 2) <= 0,
                'service_paused' => $paused,
                'active_alert' => $alert ? ['alert_type' => $alert->alert_type, 'message' => $alert->message, 'created_at' => $alert->created_at] : null,
            ],
            'prepaid' => [
                'allocated_usd' => $allocatedUsd,
                'consumed_usd' => $consumedUsd,
                'remaining_usd' => $balance,
                'available_to_allocate_usd' => $availableUsd,
                'bunny_month_charges_usd' => $monthChargesUsd,
                'last_sync_at' => $lastSyncAt ? \Illuminate\Support\Carbon::parse($lastSyncAt)->toIso8601String() : null,
                'live_available' => $bunnyError === null,
            ],
            'bunny_account' => $bunnyAccount,
            'bunny_error' => $bunnyError,
            'transactions' => $transactions,
            'methods' => [
                'voucher' => $this->methods->enabled('voucher', $tenant->id),
                'manual' => $this->methods->enabled('manual', $tenant->id),
            ],
            'transfer_details' => DB::table('billing_transfer_details')
                ->where('enabled', true)
                ->get(['method', 'details'])
                ->map(fn ($row) => ['method' => $row->method, 'details' => json_decode((string) $row->details, true)]),
            'generated_at' => now('UTC')->toIso8601String(),
        ]);
    }

    public function redeemVoucher(Request $request): JsonResponse
    {
        $tenant = currentTenant();
        $this->authorizeTenantAdmin($request->user(), $tenant);
        $data = $request->validate(['code' => ['required', 'string', 'max:80']]);

        try {
            $voucher = $this->vouchers->inspect($tenant, $data['code']);
            if ($voucher->currency !== 'USD') {
                throw ValidationException::withMessages(['code' => ['This code is not a Bunny USD recharge code.']]);
            }
            $available = (float) $this->prepaid->availableToAllocateUsd();
            if ((float) $voucher->value > $available + 0.001) {
                throw ValidationException::withMessages(['code' => ['Live Bunny balance is not sufficient to activate this code right now. Please try again after the Bunny account is recharged.']]);
            }

            $result = DB::transaction(function () use ($tenant, $request, $data, $voucher): array {
                $redeemed = $this->vouchers->redeem($tenant, $request->user(), $data['code'], (string) $request->ip());
                DB::table('bunny_prepaid_allocations')->insert([
                    'tenant_id' => $tenant->id,
                    'amount_usd' => (string) $voucher->value,
                    'consumed_usd' => '0.00',
                    'bunny_balance_at_allocation' => (string) ($this->prepaid->availableToAllocateUsd() ?: '0.00'),
                    'bunny_last_recharge_usd' => null,
                    'wallet_transaction_id' => $redeemed['transaction']->id,
                    'reference' => 'VOUCHER-'.$voucher->id,
                    'note' => 'Bunny USD voucher redemption',
                    'actor_id' => $request->user()->id,
                    'created_at' => now('UTC'),
                    'updated_at' => now('UTC'),
                ]);
                return $redeemed;
            });
            $this->notifications->syncState($tenant, (string) DB::table('billing_wallets')->where('tenant_id', $tenant->id)->value('balance'), '0.00');

            return response()->json([
                'message' => 'Bunny balance recharged successfully.',
                'amount_usd' => (string) $voucher->value,
                'balance' => (string) $result['wallet']->balance,
                'currency' => $result['wallet']->currency,
            ]);
        } catch (ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            return response()->json(['message' => 'Could not redeem code: '.$exception->getMessage()], 500);
        }
    }

    public function submitManualTopup(Request $request, BillingManualTopupService $topups): JsonResponse
    {
        $tenant = currentTenant();
        $this->authorizeTenantAdmin($request->user(), $tenant);
        $wallet = $this->wallets->wallet($tenant);
        if ($wallet->currency !== 'USD') {
            throw ValidationException::withMessages(['currency' => ['Bunny top-ups are only available for USD wallets.']]);
        }
        $data = $request->validate([
            'method' => ['required', 'string', 'in:instapay,mobile_wallet,bank_transfer'],
            'claimed_amount' => ['required', 'string', 'regex:/^(?=.*[1-9])\d{1,16}(?:\.\d{1,2})?$/'],
            'currency' => ['required', 'string', 'size:3', 'in:USD'],
            'transaction_number' => ['required', 'string', 'max:160'],
            'transferred_at' => ['required', 'date', 'before_or_equal:today'],
            'receipt' => ['required', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:10240'],
        ]);
        $topup = $topups->submit($tenant, $request->user(), $data, $request->file('receipt'));

        return response()->json(['message' => 'Top-up request submitted for review.', 'request' => $topup], 201);
    }

    private function authorizeTenantAdmin(User $user, Tenant $tenant): void
    {
        $membership = $user->memberships()->where('tenant_id', $tenant->id)->first();
        abort_unless(
            $membership && $membership->roles()->whereIn('slug', ['tenant_owner', 'admin', 'tenant_admin'])->exists(),
            403,
            'Tenant admin access is required.',
        );
    }
}
