<?php

namespace App\Services\Billing;

use Illuminate\Support\Facades\DB;

class BillingAlertService
{
    public function raise(?int $tenantId, string $type, ?string $period, string $message, array $details = [], string $severity = 'warning'): void
    {
        $query = DB::table('billing_alerts')->where('alert_type', $type)->whereNull('resolved_at');
        $tenantId === null ? $query->whereNull('tenant_id') : $query->where('tenant_id', $tenantId);
        $period === null ? $query->whereNull('billing_period') : $query->where('billing_period', $period);
        $existing = $query->first();
        if ($existing) {
            DB::table('billing_alerts')->where('id', $existing->id)->update([
                'last_raised_at' => now(), 'message' => $message, 'severity' => $severity,
                'details' => json_encode($details, JSON_THROW_ON_ERROR), 'updated_at' => now(),
            ]);
            return;
        }

        DB::table('billing_alerts')->insert([
            'tenant_id' => $tenantId, 'alert_type' => $type, 'billing_period' => $period,
            'severity' => $severity, 'message' => $message,
            'details' => json_encode($details, JSON_THROW_ON_ERROR),
            'first_raised_at' => now(), 'last_raised_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    public function resolve(?int $tenantId, string $type, ?string $period): void
    {
        $query = DB::table('billing_alerts')->where('alert_type', $type)->whereNull('resolved_at');
        $tenantId === null ? $query->whereNull('tenant_id') : $query->where('tenant_id', $tenantId);
        $period === null ? $query->whereNull('billing_period') : $query->where('billing_period', $period);
        $query->update(['resolved_at' => now(), 'updated_at' => now()]);
    }
}
