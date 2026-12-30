<?php

namespace App\Services\Billing;

use App\Models\BillingWallet;
use App\Models\BillingWalletTransaction;
use App\Models\MediaAsset;
use App\Models\Tenant;
use App\Models\User;
use App\Services\Bunny\BunnyService;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Bunny is a single prepaid USD account shared by tenants. This service ties
 * tenant wallets (USD) to the live Bunny /billing balance so an admin can only
 * allocate credit that actually exists on the Bunny account, and only the
 * incremental Bunny invoice delta is charged to the owning tenant's wallet.
 *
 * The Bunny master balance is never debited by this service: tenants consume
 * their own prepaid allocation only, and Bunny service is paused once their
 * allocation reaches zero.
 */
class BunnyPrepaidWalletService
{
    public function __construct(
        private readonly BunnyService $bunny,
        private readonly BillingWalletService $wallets,
        private readonly BunnyPrepaidNotificationService $notifications,
    ) {}

    /**
     * Live Bunny balance minus tenant allocations that have not been consumed.
     * Used to prevent voucher/top-up credits from exceeding the actual Bunny
     * prepaid balance.
     */
    public function availableToAllocateUsd(): string
    {
        return (string) ($this->snapshot()['totals']['available_to_allocate_usd'] ?? '0.00');
    }

    /** @return array<string, mixed> */
    public function snapshot(): array
    {
        $billingResponse = $this->bunny->accountBillingDetails();
        if (! $billingResponse->successful() || ! is_array($billingResponse->data)) {
            throw new \RuntimeException('Bunny billing could not be read (HTTP '.$billingResponse->status.').', 502);
        }
        $data = $billingResponse->data;
        $balance = floor(((float) ($data['Balance'] ?? 0)) * 100) / 100;
        $monthCharges = (float) ($data['ThisMonthCharges'] ?? 0);
        $billableBytes = (int) ($data['MonthlyBandwidthUsed'] ?? 0);
        $vatRate = (float) ($data['VATRate'] ?? 0);
        $traffic = 0.0;
        foreach (['EUTraffic', 'USTraffic', 'ASIATraffic', 'AFTraffic', 'SATraffic'] as $region) {
            $traffic += (float) ($data['MonthlyCharges'.$region] ?? 0);
        }
        $storage = (float) ($data['MonthlyChargesStorage'] ?? 0);
        $taxes = (float) ($data['MonthlyChargesTaxes'] ?? 0);

        $lastRecharge = null;
        $firstTimestamp = null;
        foreach ($data['BillingRecords'] ?? [] as $record) {
            if (! is_array($record) || empty($record['Timestamp'])) continue;
            $timestamp = (string) $record['Timestamp'];
            if ($firstTimestamp === null || $timestamp < $firstTimestamp) $firstTimestamp = $timestamp;
            if ($lastRecharge === null && (int) ($record['Type'] ?? 0) === 2 && (float) ($record['Amount'] ?? 0) > 0) {
                $lastRecharge = [
                    'amount' => (float) $record['Amount'],
                    'timestamp' => $timestamp,
                    'payer' => $record['Payer'] ?? null,
                ];
            }
        }

        $wallets = BillingWallet::withoutGlobalScopes()->where('currency', 'USD')->get()->keyBy('tenant_id');
        $allocatedRows = DB::table('bunny_prepaid_allocations')
            ->selectRaw('tenant_id, SUM(amount_usd) AS total, COUNT(*) AS count')->groupBy('tenant_id')->get()->keyBy('tenant_id');
        $usageQuery = BillingWalletTransaction::withoutGlobalScopes()
            ->where('type', 'usage_charge')->where('currency', 'USD')->where('reference', 'like', 'BUNNY-%');
        $usageRows = (clone $usageQuery)->selectRaw('tenant_id, SUM(ABS(amount)) AS total, MAX(created_at) AS last_sync_at')->groupBy('tenant_id')->get()->keyBy('tenant_id');
        $lastSyncAt = (clone $usageQuery)->max('created_at');
        $shortfallRows = (clone $usageQuery)
            ->where('meta', 'like', '%"shortfall_usd":"%')
            ->get(['tenant_id', 'meta']);
        $shortfallByTenant = [];
        foreach ($shortfallRows as $row) {
            $meta = json_decode((string) $row->meta, true);
            $value = (float) ($meta['shortfall_usd'] ?? 0);
            if ($value > 0) $shortfallByTenant[$row->tenant_id] = ($shortfallByTenant[$row->tenant_id] ?? 0.0) + $value;
        }
        $activeAlerts = DB::table('billing_alerts')
            ->whereIn('alert_type', ['bunny_prepaid_low_balance', 'bunny_prepaid_exhausted'])
            ->whereNull('resolved_at')->get()->keyBy('tenant_id');

        $totalAllocated = round((float) $allocatedRows->sum('total'), 2);
        $totalConsumed = round((float) $usageRows->sum('total'), 2);
        $totalRemaining = max(0.0, floor(($totalAllocated - $totalConsumed) * 100) / 100);
        $available = max(0.0, floor(($balance - $totalRemaining) * 100) / 100);

        $attribution = $this->monthAttribution();
        $tenants = Tenant::withoutGlobalScopes()->orderBy('name')->get(['id', 'name', 'slug', 'settings_json']);
        $rows = [];
        foreach ($tenants as $tenant) {
            $allocated = round((float) ($allocatedRows->get($tenant->id)?->total ?? 0), 2);
            $consumed = round((float) ($usageRows->get($tenant->id)?->total ?? 0), 2);
            $walletBalance = $wallets->has($tenant->id) ? round((float) $wallets->get($tenant->id)->balance, 2) : 0.0;
            $monthCharge = $attribution['single_tenant'] && $attribution['tenant_id'] === $tenant->id
                ? round($monthCharges, 2) : 0.0;
            $hasBunnyWallet = $wallets->has($tenant->id) || $allocated > 0.0 || $consumed > 0.0;
            if (! $hasBunnyWallet && ! in_array($tenant->id, $attribution['tenant_ids'], true)) continue;
            $state = ! $hasBunnyWallet ? 'none'
                : ($walletBalance <= 0 ? 'exhausted'
                    : ($walletBalance <= (float) $this->notifications->thresholdUsd($tenant) ? 'low' : 'healthy'));
            $tenantAlert = $activeAlerts->get($tenant->id);
            $rows[] = [
                'tenant_id' => $tenant->id,
                'name' => $tenant->name,
                'slug' => $tenant->slug,
                'allocated_usd' => number_format($allocated, 2, '.', ''),
                'consumed_usd' => number_format($consumed, 2, '.', ''),
                'remaining_usd' => number_format($walletBalance, 2, '.', ''),
                'ledger_remaining_usd' => number_format(max(0.0, $allocated - $consumed), 2, '.', ''),
                'month_charges_usd' => number_format($monthCharge, 2, '.', ''),
                'shortfall_usd' => number_format(round((float) ($shortfallByTenant[$tenant->id] ?? 0), 2), 2, '.', ''),
                'low_balance_threshold_usd' => $this->notifications->thresholdUsd($tenant),
                'service_state' => $state === 'healthy' ? 'active' : $state,
                'bunny_paused' => $state === 'exhausted',
                'active_alert' => $tenantAlert ? $tenantAlert->alert_type : null,
                'last_sync_at' => $usageRows->get($tenant->id)?->last_sync_at,
                'is_bunny_owner' => in_array($tenant->id, $attribution['tenant_ids'], true),
                'currency' => 'USD',
            ];
        }

        return [
            'bunny_account' => [
                'balance_usd' => number_format($balance, 2, '.', ''),
                'this_month_charges_usd' => number_format($monthCharges, 8, '.', ''),
                'traffic_charges_usd' => number_format($traffic, 8, '.', ''),
                'storage_charges_usd' => number_format($storage, 8, '.', ''),
                'tax_charges_usd' => number_format($taxes, 8, '.', ''),
                'vat_rate_percent' => $vatRate,
                'billable_bandwidth_bytes' => $billableBytes,
                'last_recharge' => $lastRecharge,
                'first_record_timestamp' => $firstTimestamp,
            ],
            'totals' => [
                'allocated_usd' => number_format($totalAllocated, 2, '.', ''),
                'consumed_usd' => number_format($totalConsumed, 2, '.', ''),
                'remaining_usd' => number_format($totalRemaining, 2, '.', ''),
                'available_to_allocate_usd' => number_format($available, 2, '.', ''),
                'shortfall_usd' => number_format(round(array_sum($shortfallByTenant), 2), 2, '.', ''),
                'last_sync_at' => $lastSyncAt,
                'currency' => 'USD',
            ],
            'settings' => [
                'low_balance_threshold_usd' => number_format((float) config('billing.bunny_prepaid.low_balance_threshold_usd', '2.00'), 2, '.', ''),
                'zero_balance_policy' => config('billing.bunny_prepaid.zero_balance_policy', 'block_both'),
                'sync_interval_minutes' => (int) config('billing.bunny_prepaid.sync_interval_minutes', 30),
            ],
            'attribution' => $attribution,
            'tenants' => $rows,
            'generated_at' => now('UTC')->toIso8601String(),
        ];
    }

    /**
     * Allocate Bunny-backed USD credit to a tenant. Never allocates more than the
     * live Bunny balance minus credit already assigned to other tenants.
     *
     * @return array<string, mixed>
     */
    public function allocate(Tenant $tenant, User $actor, string $amount, ?string $reference, ?string $note, string $idempotencyKey): array
    {
        if (! preg_match('/^\d{1,12}(?:\.\d{1,2})?$/', $amount) || (float) $amount <= 0) {
            throw ValidationException::withMessages(['amount' => ['Enter a positive USD amount with at most 2 decimals.']]);
        }
        $amount = number_format((float) $amount, 2, '.', '');

        return Cache::lock('bunny-prepaid-allocation', 15)->block(20, function () use ($tenant, $actor, $amount, $reference, $note, $idempotencyKey): array {
            return DB::transaction(function () use ($tenant, $actor, $amount, $reference, $note, $idempotencyKey): array {
                $existing = BillingWalletTransaction::withoutGlobalScopes()
                    ->where('tenant_id', $tenant->id)->where('idempotency_key', $idempotencyKey)->first();
                if ($existing) {
                    return ['already_applied' => true, 'transaction' => $existing, 'snapshot' => $this->snapshot()];
                }

                $wallet = BillingWallet::withoutGlobalScopes()->where('tenant_id', $tenant->id)->first();
                if (! $wallet) {
                    $wallet = $this->wallets->wallet($tenant);
                }
                if ($wallet->currency !== 'USD') {
                    if ((float) $wallet->balance != 0) {
                        throw ValidationException::withMessages(['amount' => ['This tenant has a non-USD wallet balance; settle it before allocating Bunny USD credit.']]);
                    }
                    $wallet->update(['currency' => 'USD']);
                }

                $snapshot = $this->snapshot();
                $available = (float) $snapshot['totals']['available_to_allocate_usd'];
                if ((float) $amount > $available + 0.00001) {
                    throw ValidationException::withMessages(['amount' => [
                        'Exceeds available Bunny balance to allocate ($'.number_format($available, 2, '.', '').').',
                    ]]);
                }

                $txReference = $reference ?: 'BUNNY-ALLOC-'.strtoupper(substr(sha1($idempotencyKey), 0, 12));
                $credited = $this->wallets->credit(
                    $tenant,
                    $amount,
                    'USD',
                    'manual_allocation',
                    $idempotencyKey,
                    $txReference,
                    'Bunny prepaid balance allocation'.($note ? ' — '.$note : ''),
                    $actor,
                    [
                        'source' => 'bunny_prepaid',
                        'bunny_balance_at_allocation' => $snapshot['bunny_account']['balance_usd'],
                        'bunny_last_recharge_usd' => $snapshot['bunny_account']['last_recharge']['amount'] ?? null,
                    ],
                );

                DB::table('bunny_prepaid_allocations')->insert([
                    'tenant_id' => $tenant->id,
                    'amount_usd' => $amount,
                    'consumed_usd' => '0.00',
                    'bunny_balance_at_allocation' => $snapshot['bunny_account']['balance_usd'],
                    'bunny_last_recharge_usd' => $snapshot['bunny_account']['last_recharge']['amount'] ?? null,
                    'wallet_transaction_id' => $credited['transaction']->id,
                    'reference' => $txReference,
                    'note' => $note,
                    'actor_id' => $actor->id,
                    'created_at' => now('UTC'),
                    'updated_at' => now('UTC'),
                ]);

                $wallet->refresh();
                $notificationState = $this->notifications->syncState($tenant, (string) $wallet->balance, '0.00');

                return ['already_applied' => false, 'transaction' => $credited['transaction'],
                    'notification_state' => $notificationState,
                    'snapshot' => $this->snapshot()];
            });
        });
    }

    /**
     * Sync incremental Bunny usage to the owning tenant's prepaid USD wallet.
     * Only the positive difference since the previous sync is charged, so an
     * increasing month-to-date invoice never double-charges the tenant.
     *
     * @return array<string, mixed>
     */
    public function syncMonthCharges(?User $actor): array
    {
        return Cache::lock('bunny-prepaid-allocation', 15)->block(20, function () use ($actor): array {
            return DB::transaction(function () use ($actor): array {
                $snapshot = $this->snapshot();
                $attribution = $snapshot['attribution'];
                if (! $attribution['single_tenant']) {
                    return ['applied' => false, 'reason' => 'Multiple tenants have active Bunny videos; exact auto-charge is disabled.', 'snapshot' => $snapshot];
                }
                $tenantId = (int) $attribution['tenant_id'];
                $tenant = Tenant::withoutGlobalScopes()->findOrFail($tenantId);
                $month = now('UTC')->format('Y-m');
                $cumulative = round((float) $snapshot['bunny_account']['this_month_charges_usd'], 2);
                $wallet = BillingWallet::withoutGlobalScopes()->where('tenant_id', $tenantId)->first();

                $priorRows = BillingWalletTransaction::withoutGlobalScopes()
                    ->where('tenant_id', $tenantId)
                    ->where('type', 'usage_charge')
                    ->where('currency', 'USD')
                    ->where('meta->source', 'bunny_core_billing')
                    ->where('meta->billing_period', $month)
                    ->orderBy('id')->get(['meta']);
                $previousSynced = round((float) $priorRows->map(fn (BillingWalletTransaction $tx): float =>
                    (float) (json_decode((string) $tx->meta, true)['bunny_month_charges_usd'] ?? 0))->max(), 2);
                $cumulativeShortfall = round((float) $priorRows->sum(fn (BillingWalletTransaction $tx): float =>
                    (float) (json_decode((string) $tx->meta, true)['shortfall_usd'] ?? 0)), 2);

                $delta = max(0.0, round($cumulative - $previousSynced, 2));
                $key = 'bunny-month-charge:'.$month.':'.number_format($cumulative, 2, '.', '');
                $existing = BillingWalletTransaction::withoutGlobalScopes()
                    ->where('tenant_id', $tenantId)->where('idempotency_key', $key)->first();
                if ($existing) {
                    $notificationState = $this->syncNotificationState($tenant, $wallet, number_format($cumulativeShortfall, 2, '.', ''));
                    return ['applied' => false, 'already_applied' => true, 'transaction' => $existing,
                        'cumulative_usd' => number_format($cumulative, 2, '.', ''),
                        'billed_usd' => number_format($previousSynced, 2, '.', ''),
                        'delta_usd' => '0.00',
                        'notification_state' => $notificationState,
                        'snapshot' => $this->snapshot()];
                }

                if (! $wallet || $wallet->currency !== 'USD') {
                    return ['applied' => false, 'reason' => 'Tenant has no USD prepaid wallet.', 'snapshot' => $snapshot];
                }
                if ($delta <= 0) {
                    $notificationState = $this->syncNotificationState($tenant, $wallet, number_format($cumulativeShortfall, 2, '.', ''));
                    return ['applied' => false, 'already_applied' => false, 'reason' => 'Bunny invoice has not increased since the last sync.',
                        'cumulative_usd' => number_format($cumulative, 2, '.', ''),
                        'billed_usd' => number_format($previousSynced, 2, '.', ''),
                        'delta_usd' => '0.00',
                        'notification_state' => $notificationState,
                        'snapshot' => $this->snapshot()];
                }

                $availableBalance = round((float) $wallet->balance, 2);
                $deduct = min($availableBalance, $delta);
                $shortfall = round($delta - $deduct, 2);
                $newBalance = number_format(round($availableBalance - $deduct, 2), 2, '.', '');
                $wallet->update(['balance' => $newBalance]);
                $this->attributeConsumption($tenantId, $deduct);

                $transaction = BillingWalletTransaction::create([
                    'tenant_id' => $tenantId,
                    'billing_wallet_id' => $wallet->id,
                    'type' => 'usage_charge',
                    'amount' => number_format(-$deduct, 2, '.', ''),
                    'balance_after' => $newBalance,
                    'currency' => 'USD',
                    'reference' => 'BUNNY-'.$month.'-'.strtoupper(substr(sha1($key), 0, 8)),
                    'reason' => 'Exact Bunny '.$month.' invoice delta (traffic + storage + VAT)'.($shortfall > 0 ? '; prepaid balance exhausted, shortfall $'.number_format($shortfall, 2, '.', '') : ''),
                    'created_by' => $actor?->id,
                    'source_snapshot_id' => null,
                    'idempotency_key' => $key,
                    'meta' => [
                        'billing_period' => $month,
                        'source' => 'bunny_core_billing',
                        'bunny_month_charges_usd' => $snapshot['bunny_account']['this_month_charges_usd'],
                        'bunny_previously_billed_usd' => number_format($previousSynced, 2, '.', ''),
                        'delta_usd' => number_format($delta, 2, '.', ''),
                        'deducted_usd' => number_format($deduct, 2, '.', ''),
                        'shortfall_usd' => number_format($shortfall, 2, '.', ''),
                        'bunny_balance_usd' => $snapshot['bunny_account']['balance_usd'],
                        'traffic_charges_usd' => $snapshot['bunny_account']['traffic_charges_usd'],
                        'storage_charges_usd' => $snapshot['bunny_account']['storage_charges_usd'],
                        'tax_charges_usd' => $snapshot['bunny_account']['tax_charges_usd'],
                        'billable_bandwidth_bytes' => $snapshot['bunny_account']['billable_bandwidth_bytes'],
                    ],
                ]);

                $notificationState = $this->notifications->syncState(
                    $tenant,
                    $newBalance,
                    number_format($cumulativeShortfall + $shortfall, 2, '.', ''),
                );

                return [
                    'applied' => true,
                    'already_applied' => false,
                    'cumulative_usd' => number_format($cumulative, 2, '.', ''),
                    'billed_usd' => number_format($previousSynced, 2, '.', ''),
                    'delta_usd' => number_format($delta, 2, '.', ''),
                    'deducted_usd' => number_format($deduct, 2, '.', ''),
                    'shortfall_usd' => number_format($shortfall, 2, '.', ''),
                    'notification_state' => $notificationState,
                    'transaction' => $transaction,
                    'snapshot' => $this->snapshot(),
                ];
            });
        });
    }

    /**
     * Attribute deducted usage to the tenant's prepaid allocations in
     * chronological order so the ledger's consumed_usd stays exact.
     */
    private function attributeConsumption(int $tenantId, float $deduct): void
    {
        $remaining = round($deduct, 2);
        if ($remaining <= 0) return;

        $allocations = DB::table('bunny_prepaid_allocations')
            ->where('tenant_id', $tenantId)
            ->orderBy('id')
            ->lockForUpdate()
            ->get(['id', 'amount_usd', 'consumed_usd']);

        foreach ($allocations as $allocation) {
            if ($remaining <= 0) break;
            $alreadyConsumed = round((float) ($allocation->consumed_usd ?? 0), 2);
            $capacity = max(0.0, round((float) $allocation->amount_usd - $alreadyConsumed, 2));
            $apply = min($capacity, $remaining);
            if ($apply <= 0) continue;

            DB::table('bunny_prepaid_allocations')
                ->where('id', $allocation->id)
                ->update([
                    'consumed_usd' => number_format(round($alreadyConsumed + $apply, 2), 2, '.', ''),
                    'updated_at' => now('UTC'),
                ]);
            $remaining = round($remaining - $apply, 2);
        }
    }

    private function syncNotificationState(Tenant $tenant, ?BillingWallet $wallet, string $shortfall = '0.00'): array
    {
        $hasAllocation = DB::table('bunny_prepaid_allocations')->where('tenant_id', $tenant->id)->exists();
        if (! $hasAllocation && (float) $shortfall <= 0) {
            return ['state' => 'unfunded', 'threshold_usd' => $this->notifications->thresholdUsd($tenant), 'notified' => 0];
        }
        return $this->notifications->syncState($tenant, $wallet ? (string) $wallet->balance : '0.00', $shortfall);
    }

    /** @return array<string, mixed> */
    private function monthAttribution(): array
    {
        try {
            $settings = \App\Models\PlatformBunnySetting::active();
            if (! $settings) return ['single_tenant' => false, 'tenant_id' => null, 'tenant_ids' => []];
            $platformSetting = new \App\Models\TenantBunnySetting([
                'tenant_id' => 0,
                'library_id' => (string) $settings->library_id,
                'library_api_key' => (string) $settings->stream_api_key,
                'stream_api_host' => $settings->stream_api_host ?: 'video.bunnycdn.com',
                'enabled' => true,
            ]);
            $list = $this->bunny->listVideos($platformSetting, 1, 1000);
            if (! $list->successful()) return ['single_tenant' => false, 'tenant_id' => null, 'tenant_ids' => []];
            $liveGuids = array_values(array_filter(array_map(
                fn ($item) => strtolower((string) ($item['guid'] ?? '')),
                is_array($list->data['items'] ?? null) ? $list->data['items'] : []
            )));
            if ($liveGuids === []) return ['single_tenant' => false, 'tenant_id' => null, 'tenant_ids' => []];
            $tenantIds = MediaAsset::withoutGlobalScope(\App\Models\Scopes\TenantScope::class)
                ->where('provider', 'bunny')->where('provider_service', 'stream')->where('type', 'video')->whereNotNull('external_id')
                ->get(['tenant_id', 'external_id', 'bunny_video_id'])
                ->filter(fn ($asset) => in_array(strtolower((string) ($asset->bunny_video_id ?: $asset->external_id)), $liveGuids, true))
                ->pluck('tenant_id')->unique()->values()->all();
            return [
                'single_tenant' => count($tenantIds) === 1,
                'tenant_id' => count($tenantIds) === 1 ? $tenantIds[0] : null,
                'tenant_ids' => $tenantIds,
            ];
        } catch (Throwable) {
            return ['single_tenant' => false, 'tenant_id' => null, 'tenant_ids' => []];
        }
    }
}
