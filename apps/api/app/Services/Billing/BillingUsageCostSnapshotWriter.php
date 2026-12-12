<?php

namespace App\Services\Billing;

use App\Models\BunnyRawSnapshot;
use App\Models\Tenant;
use App\Models\UsageSnapshot;

final class BillingUsageCostSnapshotWriter
{
    public function record(Tenant $tenant, string $date, string $subjectId, string $cumulativeAmount, string $currency, string $quality, string $method, BunnyRawSnapshot $source): void
    {
        $prior = UsageSnapshot::withoutGlobalScopes()->where('tenant_id', $tenant->id)->where('metric', 'cost_preview')->where('subject_type', 'library')->where('subject_id', $subjectId)->where('usage_date', '<', $date)->where('usage_date', '>=', substr($date, 0, 7).'-01')->orderByDesc('usage_date')->first();
        $previousAmount = '0.00';
        if ($prior) {
            $days = UsageSnapshot::withoutGlobalScopes()->where('tenant_id', $tenant->id)->where('metric', 'cost_preview')->where('subject_type', 'library')->where('subject_id', $subjectId)->whereBetween('usage_date', [substr($date, 0, 7).'-01', $prior->usage_date])->get();
            foreach ($days as $day) $previousAmount = bcadd($previousAmount, (string) $day->value, 8);
        }
        $daily = bcsub($cumulativeAmount, $previousAmount, 8);
        // SQLite stores Eloquent's cast date as a midnight datetime in tests,
        // while DATE predicates can be compared as YYYY-MM-DD. Match by date
        // semantics so a same-day resync updates the existing unique row.
        $snapshot = UsageSnapshot::withoutGlobalScopes()
            ->where('tenant_id', $tenant->id)
            ->whereDate('usage_date', $date)
            ->where('metric', 'cost_preview')
            ->where('subject_type', 'library')
            ->where('subject_id', $subjectId)
            ->first();
        if (! $snapshot) {
            $snapshot = new UsageSnapshot([
                'tenant_id' => $tenant->id,
                'usage_date' => $date,
                'metric' => 'cost_preview',
                'subject_type' => 'library',
                'subject_id' => $subjectId,
            ]);
        }
        $snapshot->fill([
            'value' => $daily,
            'unit' => $currency,
            'data_quality' => $quality,
            'method' => $method.' Daily delta derived from consecutive cumulative billing snapshots.',
            'source_snapshot_id' => $source->id,
            'observed_at' => $source->fetched_at,
        ])->save();
    }
}
