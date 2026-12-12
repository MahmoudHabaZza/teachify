<?php

namespace App\Services\Billing;

use App\Models\ReconciliationRun;
use App\Models\TenantBunnySetting;
use Illuminate\Support\Facades\DB;

final class BunnyReconciliationService
{
    public function __construct(private readonly BillingAlertService $alerts) {}

    public function runDaily(): ReconciliationRun
    {
        $period = now('UTC')->format('Y-m');
        $summary = DB::table('bunny_raw_snapshots')->whereNull('tenant_id')->where('scope', 'billing_summary')->orderByDesc('fetched_at')->first();
        $accountBilling = DB::table('bunny_raw_snapshots')->whereNull('tenant_id')->where('scope', 'account_billing_details')->orderByDesc('fetched_at')->first();
        $settings = TenantBunnySetting::withoutGlobalScopes()->where('enabled', true)->with(['tenant' => fn ($query) => $query->withoutGlobalScopes()])->get();
        $missing = [];
        $expectedBytes = '0';
        $expectedStorageBytes = '0';
        $expectedAmount = '0';
        $zoneIds = [];

        if (! $summary || ! $accountBilling) $missing[] = 'account_snapshot_missing';
        if (! $summary || now('UTC')->diffInHours($summary->fetched_at) > 24) $missing[] = 'billing_summary_stale';
        if (! $accountBilling || now('UTC')->diffInHours($accountBilling->fetched_at) > 24) $missing[] = 'account_billing_stale';

        $summaryRows = [];
        $body = '';
        if ($summary) {
            $body = \Illuminate\Support\Facades\Crypt::decryptString($summary->raw_body);
            $decoded = json_decode($body, true, 512, JSON_BIGINT_AS_STRING);
            $summaryRows = is_array($decoded) && isset($decoded['items']) && is_array($decoded['items']) ? $decoded['items'] : (is_array($decoded) ? $decoded : []);
        }

        foreach ($settings as $setting) {
            $library = DB::table('bunny_raw_snapshots')->where('tenant_id', $setting->tenant_id)->where('scope', 'library_details')->orderByDesc('fetched_at')->first();
            if (! $library || now('UTC')->diffInHours($library->fetched_at) > 24) {
                $missing[] = 'tenant_library_snapshot_missing:'.$setting->tenant_id;
                continue;
            }
            $libraryPayload = json_decode($library->payload, true) ?: [];
            $expectedStorageBytes = bcadd($expectedStorageBytes, (string) ($libraryPayload['StorageUsage'] ?? '0'), 0);
            $zoneId = (int) ($libraryPayload['PullZoneId'] ?? 0);
            if ($zoneId <= 0 || isset($zoneIds[$zoneId])) {
                $missing[] = 'tenant_pull_zone_missing_or_duplicate:'.$setting->tenant_id;
                continue;
            }
            $zoneIds[$zoneId] = true;
            $row = collect($summaryRows)->first(fn ($item) => is_array($item) && (int) ($item['PullZoneId'] ?? 0) === $zoneId);
            if (! $row) {
                $missing[] = 'tenant_pull_zone_absent_from_bunny_summary:'.$setting->tenant_id;
                continue;
            }
            $expectedBytes = bcadd($expectedBytes, (string) ($row['MonthlyBandwidthUsed'] ?? '0'), 0);
            $monthlyUsage = (new \App\Services\Bunny\DTO\BunnyApiResponse('billing/summary', null, $body ?? '', 200))->decimalForPullZone($zoneId);
            if ($monthlyUsage === null) {
                $missing[] = 'tenant_monthly_usage_unreadable:'.$setting->tenant_id;
                continue;
            }
            $expectedAmount = bcadd($expectedAmount, $monthlyUsage, 8);
        }

        $accountBytes = '0';
        $accountPullZoneAmount = '0';
        foreach ($summaryRows as $row) {
            if (! is_array($row) || ! isset($row['PullZoneId'])) continue;
            $accountBytes = bcadd($accountBytes, (string) ($row['MonthlyBandwidthUsed'] ?? '0'), 0);
            $monthlyUsage = (new \App\Services\Bunny\DTO\BunnyApiResponse('billing/summary', null, $body, 200))->decimalForPullZone((int) $row['PullZoneId']);
            if ($monthlyUsage !== null) $accountPullZoneAmount = bcadd($accountPullZoneAmount, $monthlyUsage, 8);
        }

        $accountTrafficAmount = '0';
        if ($accountBilling) {
            $billingBody = \Illuminate\Support\Facades\Crypt::decryptString($accountBilling->raw_body);
            $billingResponse = new \App\Services\Bunny\DTO\BunnyApiResponse('billing', null, $billingBody, (int) $accountBilling->http_status);
            $trafficFields = ['MonthlyChargesEUTraffic', 'MonthlyChargesUSTraffic', 'MonthlyChargesASIATraffic', 'MonthlyChargesAFTraffic', 'MonthlyChargesSATraffic'];
            foreach ($trafficFields as $field) {
                $amount = $billingResponse->decimalField($field);
                if ($amount === null) {
                    $missing[] = 'account_traffic_charge_field_missing:'.$field;
                    continue;
                }
                $accountTrafficAmount = bcadd($accountTrafficAmount, $amount, 8);
            }
        }

        // Bunny's account billing details expose account-level charge amounts but do not
        // document an account-wide storage-byte total. This reconciliation compares exact
        // tenant Pull Zone meters against the account's authoritative Billing Summary;
        // storage units remain library-exact and are explicitly reported as unavailable
        // for account-level quantity reconciliation.
        $bandwidthVariance = bcsub($expectedBytes, $accountBytes, 0);
        $amountVariance = bcsub($expectedAmount, $accountTrafficAmount, 8);
        $bandwidthTolerance = (string) config('billing.reconciliation_tolerance_bytes', '0');
        $amountTolerance = (string) config('billing.reconciliation_tolerance', '0');
        if (bccomp(ltrim($bandwidthVariance, '-'), $bandwidthTolerance, 0) > 0) $missing[] = 'account_bandwidth_variance_exceeds_tolerance';
        if (bccomp(ltrim($amountVariance, '-'), $amountTolerance, 8) > 0) $missing[] = 'account_pull_zone_amount_variance_exceeds_tolerance';
        $status = $missing === [] ? 'reconciled' : 'held';
        $run = ReconciliationRun::create([
            'scope' => 'daily',
            'billing_period' => $period,
            'status' => $status,
            'expected_bandwidth_bytes' => $expectedBytes,
            'account_bandwidth_bytes' => $accountBytes,
            'bandwidth_variance_bytes' => $bandwidthVariance,
            'expected_storage_bytes' => $expectedStorageBytes,
            'account_storage_bytes' => null,
            'storage_variance_bytes' => null,
            'expected_amount' => $expectedAmount,
            'account_amount' => $accountTrafficAmount,
            'amount_variance' => $amountVariance,
            'currency' => config('billing.currency', 'USD'),
            'tolerance' => $amountTolerance,
            'affected_periods' => $status === 'held' ? [$period] : [],
            'details' => [
                'compared_scope' => 'sum of configured tenant Pull Zones against the exact same PullZoneId rows in Bunny account Billing Summary',
                'matched_pull_zones' => count($zoneIds),
                'account_pull_zones' => count(array_filter($summaryRows, fn ($row) => is_array($row) && isset($row['PullZoneId']))),
                'account_pull_zone_monthly_usage_total' => $accountPullZoneAmount,
                'account_pull_zone_traffic_charge_total' => $accountTrafficAmount,
                'bandwidth_tolerance_bytes' => $bandwidthTolerance,
                'amount_tolerance' => $amountTolerance,
                'missing_or_stale' => $missing,
                'storage_quantity_reconciliation' => 'unavailable: official account billing response provides storage charges, not a documented aggregate storage-byte quantity',
                'amount_reconciliation' => 'manual Bunny invoice check required; account charges include services outside tenant Pull Zones',
            ],
            'ran_at' => now('UTC'),
        ]);
        if ($status !== 'reconciled') {
            $this->alerts->raise(null, 'account_reconciliation_failed', $period, 'Bunny account reconciliation is incomplete; affected wallet charges remain held.', ['run_id' => $run->id, 'missing_or_stale' => $missing], 'critical');
        } else {
            $this->alerts->resolve(null, 'account_reconciliation_failed', $period);
        }
        return $run;
    }
}
