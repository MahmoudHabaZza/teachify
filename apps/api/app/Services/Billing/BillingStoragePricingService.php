<?php

namespace App\Services\Billing;

use App\Models\BunnyRawSnapshot;
use App\Models\ChargePreview;
use App\Models\PricingVersion;
use App\Models\Tenant;
use App\Models\TenantBunnySetting;
use Illuminate\Support\Facades\DB;

final class BillingStoragePricingService
{
    public function __construct(
        private readonly BillingRuntimeSettingService $settings,
        private readonly BillingMoneyCalculator $money,
        private readonly BillingWalletService $wallets,
        private readonly BillingAlertService $alerts,
        private readonly BillingUsageCostSnapshotWriter $costSnapshots,
    ) {}

    public function preview(Tenant $tenant, TenantBunnySetting $tenantSetting, BunnyRawSnapshot $snapshot, string $period, ?string $periodHold, bool $reconciled): ChargePreview
    {
        $mode = $this->mode($tenant->id);
        $bytes = $snapshot->payload['StorageUsage'] ?? null;
        if (! is_int($bytes) && ! (is_string($bytes) && ctype_digit($bytes))) return $this->held($tenant, $period, $snapshot, 'storage_usage_missing', null, null);

        $watermark = hash('sha256', $period.'|storage|'.$bytes.'|'.$snapshot->payload_hash.'|'.$mode);
        $prior = ChargePreview::withoutGlobalScopes()->where('tenant_id', $tenant->id)->where('billing_period', $period)->where('metric', 'storage')->where('watermark', $watermark)->first();
        $price = PricingVersion::query()->where('metric', 'storage')->where(fn ($query) => $query->whereNull('tenant_id')->orWhere('tenant_id', $tenant->id))
            ->where('effective_from', '<=', now('UTC'))->where(fn ($query) => $query->whereNull('effective_to')->orWhere('effective_to', '>', now('UTC')))
            ->orderByRaw('tenant_id IS NULL')->orderByDesc('effective_from')->first();
        $heldReason = $periodHold;
        $amount = null;
        $units = (string) $bytes;
        $method = 'Bunny Core GET /videolibrary/{id} StorageUsage bytes; no extra charge in this mode.';

        if ($mode === 'library_storage_usage') {
            $method = 'Approximation: latest exact library StorageUsage (bytes) × configured monthly price per GiB-month × elapsed UTC month fraction; no interpolation of missing source data. Cost is labeled estimated.';
            if (! $price) $heldReason ??= 'storage_price_not_configured';
            elseif ($price->effective_from->lessThanOrEqualTo(now('UTC')->startOfMonth())) {
                $daysInMonth = (int) now('UTC')->daysInMonth;
                $elapsedDays = (int) now('UTC')->day;
                $gibMonths = bcmul(bcdiv((string) $bytes, '1073741824', 12), bcdiv((string) $elapsedDays, (string) $daysInMonth, 12), 12);
                $amount = $this->money->multiply($gibMonths, (string) $price->unit_price, (string) $price->markup_percent, 2);
                $units = $gibMonths;
            } else {
                $heldReason ??= 'storage_price_not_effective_for_full_period';
            }
        } elseif ($mode === 'bundled_in_bandwidth') {
            $method = 'No separate storage line. Super Admin configures the Bunny MonthlyUsage pricing factor as inclusive of the tenant storage margin.';
            $amount = '0.00';
            $price = null;
        } else {
            $method = 'Storage usage is visible from the exact library StorageUsage snapshot. No storage price is applied while mode is held.';
            $heldReason ??= 'storage_pricing_mode_held';
        }

        if (! $tenantSetting->last_synced_at || $tenantSetting->last_synced_at->lessThan(now('UTC')->subMinutes((int) config('billing.freshness_minutes', 180)))) $heldReason ??= 'stale_or_incomplete_sync';
        if (! $reconciled) $heldReason ??= 'period_not_reconciled';

        $alreadyChargedRaw = DB::table('billing_wallet_transactions')->where('tenant_id', $tenant->id)->whereIn('type', ['usage_charge', 'adjustment'])
            ->where('currency', $price?->currency ?? config('billing.currency', 'USD'))->where('meta->billing_period', $period)->where('meta->metric', 'storage')
            ->selectRaw('COALESCE(SUM(amount), 0) AS total')->value('total');
        $alreadyCharged = bcsub('0', (string) ($alreadyChargedRaw ?: '0'), 2);
        $delta = $amount === null ? '0.00' : bcsub($amount, $alreadyCharged, 2);
        $isShadow = $this->settings->mode($tenant->id) !== 'live';
        $status = $heldReason ? 'held' : ($isShadow ? 'shadow' : ($mode === 'bundled_in_bandwidth' ? 'bundled' : 'ready'));
        $inputs = [
            'storage_pricing_mode' => $mode,
            'storage_usage_bytes' => (string) $bytes,
            'unit' => $mode === 'library_storage_usage' ? 'GiB-month' : 'bytes',
            'unit_price' => $price?->unit_price,
            'markup_percent' => $price?->markup_percent,
            'expected_amount' => $amount,
            'previous_net_charges' => $alreadyCharged,
            'charge_delta' => $delta,
            'formula' => $method,
            'cost_data_quality' => $mode === 'library_storage_usage' ? 'estimated' : 'exact',
            'source_snapshot_id' => $snapshot->id,
            'billing_period' => $period,
        ];
        $preview = ChargePreview::withoutGlobalScopes()->updateOrCreate(
            ['tenant_id' => $tenant->id, 'billing_period' => $period, 'metric' => 'storage', 'watermark' => $watermark],
            [
                'units' => $units, 'unit_price' => $price?->unit_price, 'markup_percent' => $price?->markup_percent ?? '0',
                'amount' => $amount, 'data_quality' => $mode === 'library_storage_usage' ? 'estimated' : 'exact',
                'units_data_quality' => 'exact', 'amount_data_quality' => $amount === null ? null : ($mode === 'library_storage_usage' ? 'estimated' : 'exact'),
                'currency' => $price?->currency ?? config('billing.currency', 'USD'), 'status' => $status,
                'hold_reason' => $heldReason, 'source_snapshot_id' => $snapshot->id, 'pricing_version_id' => $price?->id,
                'calculation_inputs' => $inputs, 'held_since' => $heldReason ? ($prior?->held_since ?? now('UTC')) : null,
            ],
        );
        if ($amount !== null && $mode === 'library_storage_usage') $this->costSnapshots->record($tenant, now('UTC')->toDateString(), 'storage', $amount, $price?->currency ?? config('billing.currency', 'USD'), 'estimated', $method, $snapshot);

        if ($heldReason || $isShadow || $mode === 'held' || $mode === 'bundled_in_bandwidth' || $amount === null || bccomp($delta, '0', 2) === 0) return $preview;
        if (! $price) return $preview;

        try {
            if (bccomp($delta, '0', 2) > 0) {
                $this->wallets->chargeUsage($tenant, $delta, $price->currency, 'BUNNY:'.$tenant->id.':'.$period.':storage:'.$watermark, 'BUNNY-STORAGE-'.$period.'-'.$watermark, $snapshot->id, $inputs + ['metric' => 'storage', 'pricing_version_id' => $price->id, 'charging_mode' => 'live']);
            } else {
                $this->wallets->adjustment($tenant, bcsub('0', $delta, 2), $price->currency, 'BUNNY-ADJ:'.$tenant->id.':'.$period.':storage:'.$watermark, 'BUNNY-ADJ-STORAGE-'.$period.'-'.$watermark, $snapshot->id, 'Append-only storage pricing correction.', $inputs + ['metric' => 'storage', 'pricing_version_id' => $price->id, 'charging_mode' => 'live', 'adjustment_reason' => 'Storage snapshot or source correction']);
            }
        } catch (\Throwable $exception) {
            $preview->forceFill(['status' => 'held', 'hold_reason' => 'wallet_currency_or_balance_error'])->save();
            $this->alerts->raise($tenant->id, 'billing_period_held', $period, 'Storage amount is visible, but wallet deduction is held.', ['metric' => 'storage', 'message' => $exception->getMessage(), 'expected_amount' => $delta], 'critical');
            return $preview->refresh();
        }
        $preview->forceFill(['status' => 'charged', 'hold_reason' => null])->save();
        return $preview->refresh();
    }

    public function mode(?int $tenantId = null): string
    {
        $mode = $this->settings->get('storage_pricing_mode', $tenantId) ?: 'held';
        return in_array($mode, ['held', 'library_storage_usage', 'bundled_in_bandwidth'], true) ? $mode : 'held';
    }

    private function held(Tenant $tenant, string $period, BunnyRawSnapshot $snapshot, string $reason, ?string $amount, ?PricingVersion $price): ChargePreview
    {
        return ChargePreview::withoutGlobalScopes()->updateOrCreate(
            ['tenant_id' => $tenant->id, 'billing_period' => $period, 'metric' => 'storage', 'watermark' => $snapshot->payload_hash],
            ['units' => '0', 'unit_price' => $price?->unit_price, 'markup_percent' => '0', 'amount' => $amount, 'data_quality' => 'estimated', 'units_data_quality' => 'exact', 'amount_data_quality' => null, 'currency' => config('billing.currency', 'USD'), 'status' => 'held', 'hold_reason' => $reason, 'source_snapshot_id' => $snapshot->id, 'pricing_version_id' => $price?->id, 'calculation_inputs' => ['storage_pricing_mode' => $this->mode($tenant->id), 'reason' => $reason], 'held_since' => now('UTC')],
        );
    }
}
