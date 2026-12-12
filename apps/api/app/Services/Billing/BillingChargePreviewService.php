<?php

namespace App\Services\Billing;

use App\Models\BunnyRawSnapshot;
use App\Models\ChargePreview;
use App\Models\PricingVersion;
use App\Models\Tenant;
use App\Models\TenantBunnySetting;
use App\Services\Bunny\DTO\BunnyApiResponse;
use Illuminate\Support\Facades\DB;

final class BillingChargePreviewService
{
    public function __construct(
        private readonly BillingRuntimeSettingService $settings,
        private readonly BillingMoneyCalculator $money,
        private readonly BillingAlertService $alerts,
        private readonly BillingWalletService $wallets,
        private readonly BillingStoragePricingService $storagePricing,
        private readonly BillingUsageCostSnapshotWriter $costSnapshots,
    ) {}

    public function previewCurrentPeriod(
        Tenant $tenant,
        TenantBunnySetting $setting,
        BunnyRawSnapshot $librarySnapshot,
        BunnyRawSnapshot $summarySnapshot,
        array $zoneBilling,
        array $accountBilling,
        ?string $featureHold = null,
    ): ChargePreview {
        return DB::transaction(function () use ($tenant, $setting, $librarySnapshot, $summarySnapshot, $zoneBilling, $accountBilling, $featureHold): ChargePreview {
            Tenant::withoutGlobalScopes()->whereKey($tenant->id)->lockForUpdate()->firstOrFail();
            return $this->previewLocked($tenant, $setting, $librarySnapshot, $summarySnapshot, $zoneBilling, $accountBilling, $featureHold);
        }, attempts: 3);
    }

    private function previewLocked(
        Tenant $tenant,
        TenantBunnySetting $setting,
        BunnyRawSnapshot $librarySnapshot,
        BunnyRawSnapshot $summarySnapshot,
        array $zoneBilling,
        array $accountBilling,
        ?string $featureHold,
    ): ChargePreview {
        $now = now('UTC');
        $period = $now->format('Y-m');
        $pullZoneId = (int) ($zoneBilling['PullZoneId'] ?? 0);
        $watermarkValue = $this->decimalFromRaw($summarySnapshot->raw_body, $pullZoneId);
        if ($watermarkValue === null) {
            return $this->held($tenant, $period, 'bunny_monthly_usage_amount', '0', $summarySnapshot, 'monthly_usage_unavailable', null, null, []);
        }

        $target = $this->periodTarget($tenant, $pullZoneId, $period, $summarySnapshot);
        $price = $target['price'];
        $markup = (string) ($price?->markup_percent ?? '0');
        // MonthlyUsage is Bunny's exact current-month cost. Price-version segments
        // are applied only to newly observed cumulative deltas; earlier usage is
        // never repriced when an administrator changes the unit price or markup.
        $amount = $target['amount'];
        $reconciliationRun = DB::table('reconciliation_runs')->where('billing_period', $period)->where('status', 'reconciled')->orderByDesc('ran_at')->first();
        $reconciled = $reconciliationRun !== null;
        $fresh = $setting->last_synced_at !== null && $setting->last_synced_at->greaterThan(now('UTC')->subMinutes((int) config('billing.freshness_minutes', 180)));
        $storageHold = $featureHold ?? (! $fresh ? 'stale_or_incomplete_sync' : null);
        $this->storagePricing->preview($tenant, $setting, $librarySnapshot, $period, $storageHold, $reconciled);
        $hold = $featureHold
            ?? (! $fresh ? 'stale_or_incomplete_sync' : null)
            ?? (! $reconciled ? 'period_not_reconciled' : null)
            ?? ($target['reason'] ?? null)
            ?? ($this->settings->mode($tenant->id) !== 'live' ? 'shadow_mode' : null);

        $signedLedgerTotal = DB::table('billing_wallet_transactions')
            ->where('tenant_id', $tenant->id)
            ->whereIn('type', ['usage_charge', 'adjustment'])
            ->where('currency', $price?->currency ?? config('billing.currency', 'USD'))
            ->where('meta->billing_period', $period)
            ->where('meta->metric', 'bunny_monthly_usage_amount')
            ->selectRaw('COALESCE(SUM(amount), 0) AS total')->value('total');
        $alreadyCharged = bcsub('0', (string) ($signedLedgerTotal ?: '0'), 2);
        $delta = $target['amount'] === null ? '0.00' : bcsub($amount, $alreadyCharged, 2);
        $watermark = hash('sha256', $period.'|'.$watermarkValue.'|'.hash('sha256', json_encode($target['segments'], JSON_THROW_ON_ERROR)));
        $inputs = [
            'bunny_monthly_usage' => $watermarkValue,
            'unit_price' => '1',
            'markup_percent' => $markup,
            'cumulative_amount' => $amount,
            'previous_charges' => (string) ($alreadyCharged ?: '0'),
            'charge_delta' => $delta,
            'formula' => 'sum(round_half_up(each newly observed Bunny MonthlyUsage delta × effective configured unit price × (1 + effective markup / 100), 8)), then round cumulative amount to 2 decimals; reconcile against net prior charges',
            'price_segments' => $target['segments'],
            'pricing_history_complete' => $target['reason'] === null,
            'period_basis' => 'UTC calendar month',
            'period_reconciled' => $reconciled,
            'account_billing_fields' => array_intersect_key($accountBilling, array_flip(['MonthlyBandwidthUsed', 'ThisMonthCharges', 'MonthlyChargesStorage'])),
        ];

        $previousPreview = ChargePreview::withoutGlobalScopes()->where('tenant_id', $tenant->id)->where('billing_period', $period)->where('metric', 'bunny_monthly_usage_amount')->where('watermark', $watermark)->first();
        $preview = ChargePreview::withoutGlobalScopes()->updateOrCreate(
            ['tenant_id' => $tenant->id, 'billing_period' => $period, 'metric' => 'bunny_monthly_usage_amount', 'watermark' => $watermark],
            [
                'units' => $watermarkValue,
                'unit_price' => $price?->unit_price,
                'markup_percent' => $markup,
                'amount' => $amount,
                'data_quality' => 'estimated',
                'units_data_quality' => 'exact',
                'amount_data_quality' => $amount !== null ? 'estimated' : null,
                'currency' => $price?->currency ?? config('billing.currency', 'USD'),
                'status' => $hold ? ($hold === 'shadow_mode' ? 'shadow' : 'held') : 'ready',
                'hold_reason' => $hold,
                'source_snapshot_id' => $summarySnapshot->id,
                'pricing_version_id' => $price?->id,
                'calculation_inputs' => $inputs,
                'held_since' => $hold && $hold !== 'shadow_mode' ? ($previousPreview?->held_since ?? $now) : null,
            ],
        );
        if ($amount !== null) $this->costSnapshots->record($tenant, now('UTC')->toDateString(), 'bunny_monthly_usage_amount', $amount, (string) ($price?->currency ?? config('billing.currency', 'USD')), 'estimated', 'Bunny Billing Summary MonthlyUsage delta multiplied by configured effective pricing and markup.', $summarySnapshot);

        if ($hold && $hold !== 'shadow_mode') {
            $this->alerts->raise($tenant->id, 'billing_period_held', $period, 'Bunny usage is visible, but the wallet deduction is held.', ['reason' => $hold, 'expected_amount' => $amount, 'currency' => $preview->currency, 'since' => $preview->held_since?->toIso8601String()], 'warning');
            return $preview;
        }
        if ($hold === 'shadow_mode') return $preview;

        if (bccomp($delta, '0', 2) > 0) {
            try {
                if ($price === null || $target['reason'] !== null) throw new \RuntimeException('Price history is incomplete.');
                $this->wallets->chargeUsage($tenant, $delta, (string) $price->currency, 'BUNNY:'.$tenant->id.':'.$period.':bunny_monthly_usage_amount:'.$watermark, 'BUNNY-'.$period.'-'.$watermark, $summarySnapshot->id, $inputs + ['billing_period' => $period, 'metric' => 'bunny_monthly_usage_amount', 'pricing_version_id' => $price->id, 'charging_mode' => 'live', 'reconciliation_run_id' => $reconciliationRun->id]);
            } catch (\Throwable $exception) {
                $preview->forceFill(['status' => 'held', 'hold_reason' => 'wallet_currency_or_balance_error'])->save();
                $this->alerts->raise($tenant->id, 'billing_period_held', $period, 'Bunny usage is visible, but the wallet deduction is held.', ['reason' => 'wallet_currency_or_balance_error', 'message' => $exception->getMessage(), 'expected_amount' => $delta, 'currency' => $price->currency], 'critical');
                return $preview->refresh();
            }
        } elseif (bccomp($delta, '0', 2) < 0) {
            try {
                if ($price === null || $target['reason'] !== null) throw new \RuntimeException('Price history is incomplete.');
                $this->wallets->adjustment($tenant, bcsub('0', $delta, 2), (string) $price->currency, 'BUNNY-ADJ:'.$tenant->id.':'.$period.':bunny_monthly_usage_amount:'.$watermark, 'BUNNY-ADJ-'.$period.'-'.$watermark, $summarySnapshot->id, 'Bunny corrected cumulative Pull Zone MonthlyUsage; append-only adjustment.', $inputs + ['billing_period' => $period, 'metric' => 'bunny_monthly_usage_amount', 'pricing_version_id' => $price->id, 'adjustment_reason' => 'Bunny source correction', 'charging_mode' => 'live', 'reconciliation_run_id' => $reconciliationRun->id]);
            } catch (\Throwable $exception) {
                $preview->forceFill(['status' => 'held', 'hold_reason' => 'wallet_currency_or_correction_error'])->save();
                $this->alerts->raise($tenant->id, 'billing_period_held', $period, 'Bunny usage correction is visible, but the wallet adjustment is held.', ['reason' => 'wallet_currency_or_correction_error', 'message' => $exception->getMessage(), 'adjustment_amount' => bcsub('0', $delta, 2)], 'critical');
                return $preview->refresh();
            }
        }

        $preview->forceFill(['status' => bccomp($delta, '0', 2) < 0 ? 'adjusted' : 'charged', 'hold_reason' => null])->save();
        $this->alerts->resolve($tenant->id, 'billing_period_held', $period);
        return $preview;
    }

    private function held(Tenant $tenant, string $period, string $metric, string $units, BunnyRawSnapshot $source, string $reason, ?string $amount, ?PricingVersion $price, array $inputs): ChargePreview
    {
        return ChargePreview::withoutGlobalScopes()->updateOrCreate(
            ['tenant_id' => $tenant->id, 'billing_period' => $period, 'metric' => $metric, 'watermark' => $source->payload_hash],
            ['units' => $units, 'unit_price' => $price?->unit_price, 'markup_percent' => $price?->markup_percent ?? '0', 'amount' => $amount, 'data_quality' => 'estimated', 'units_data_quality' => 'exact', 'amount_data_quality' => $amount !== null ? 'estimated' : null, 'currency' => $price?->currency, 'status' => 'held', 'hold_reason' => $reason, 'source_snapshot_id' => $source->id, 'pricing_version_id' => $price?->id, 'calculation_inputs' => $inputs, 'held_since' => now('UTC')],
        );
    }

    private function decimalFromRaw(string $raw, int $pullZoneId): ?string
    {
        return (new BunnyApiResponse('billing/summary', null, $raw, 200))->decimalForPullZone($pullZoneId);
    }

    /** @return array{amount:?string,price:?PricingVersion,segments:list<array<string,mixed>>,reason:?string} */
    private function periodTarget(Tenant $tenant, int $pullZoneId, string $period, BunnyRawSnapshot $current): array
    {
        $start = now('UTC')->startOfMonth();
        $snapshots = BunnyRawSnapshot::query()->whereNull('tenant_id')->where('scope', 'billing_summary')->where('fetched_at', '>=', $start)->orderBy('fetched_at')->orderBy('id')->get();
        if (! $snapshots->contains('id', $current->id)) $snapshots->push($current);
        $previous = null;
        $previousObservedAt = null;
        $amount = '0.00';
        $segments = [];
        $lastPrice = null;
        $reason = null;

        foreach ($snapshots as $snapshot) {
            $usage = $this->decimalFromRaw((string) $snapshot->raw_body, $pullZoneId);
            if ($usage === null) continue;
            $delta = $previous === null ? $usage : bcsub($usage, $previous, 8);
            if (bccomp($delta, '0', 8) === 0) {
                $previous = $usage;
                $previousObservedAt = $snapshot->fetched_at;
                continue;
            }
            $at = $snapshot->fetched_at;
            $price = PricingVersion::query()
                ->where(fn ($q) => $q->whereNull('tenant_id')->orWhere('tenant_id', $tenant->id))
                ->where('metric', 'bunny_monthly_usage_amount')
                ->where('effective_from', '<=', $at)
                ->where(fn ($q) => $q->whereNull('effective_to')->orWhere('effective_to', '>', $at))
                ->orderByRaw('tenant_id IS NULL')->orderByDesc('effective_from')->first();

            if ($previous === null && $price && $price->effective_from->greaterThan($start)) {
                $reason = 'pricing_not_effective_for_full_observed_period';
            }
            if ($previous !== null && $previousObservedAt !== null) {
                $boundary = PricingVersion::query()
                    ->where(fn ($q) => $q->whereNull('tenant_id')->orWhere('tenant_id', $tenant->id))
                    ->where('metric', 'bunny_monthly_usage_amount')
                    ->where('effective_from', '>', $previousObservedAt)
                    ->where('effective_from', '<=', $at)->exists();
                if ($boundary) $reason = 'pricing_changed_between_cumulative_observations';
            }
            if (! $price) {
                $reason = 'pricing_version_missing_for_usage_delta';
                $previous = $usage;
                $previousObservedAt = $snapshot->fetched_at;
                continue;
            }
            if ($lastPrice && $lastPrice->currency !== $price->currency) $reason = 'pricing_currency_changed_within_period';
            $segmentAmount = $this->money->multiply($delta, (string) $price->unit_price, (string) $price->markup_percent, 8);
            $amount = bcadd($amount, $segmentAmount, 8);
            $segments[] = ['snapshot_id' => $snapshot->id, 'observed_at' => $at->toIso8601String(), 'units_delta' => $delta, 'unit_price' => (string) $price->unit_price, 'markup_percent' => (string) $price->markup_percent, 'amount_delta' => $segmentAmount, 'pricing_version_id' => $price->id, 'currency' => $price->currency];
            $lastPrice = $price;
            $previous = $usage;
            $previousObservedAt = $snapshot->fetched_at;
        }

        return ['amount' => $reason === null ? $this->money->roundHalfUp($amount, 2) : null, 'price' => $lastPrice, 'segments' => $segments, 'reason' => $reason];
    }
}
