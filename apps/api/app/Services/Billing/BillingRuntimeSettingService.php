<?php

namespace App\Services\Billing;

use Illuminate\Support\Facades\DB;

class BillingRuntimeSettingService
{
    public function get(string $key, ?int $tenantId = null): ?string
    {
        if ($tenantId !== null) {
            $value = DB::table('billing_runtime_settings')->where('tenant_scope_id', $tenantId)->where('key', $key)->value('value');
            if ($value !== null) return (string) $value;
        }
        $value = DB::table('billing_runtime_settings')->where('tenant_scope_id', 0)->where('key', $key)->value('value');
        return $value !== null ? (string) $value : null;
    }

    public function mode(?int $tenantId = null): string
    {
        return $this->get('charging_mode', $tenantId) ?: (string) config('billing.charging_mode', 'shadow');
    }

    public function put(string $key, string $value, int $actorId, ?int $tenantId = null): void
    {
        $scopeId = $tenantId ?? 0;
        $query = DB::table('billing_runtime_settings')->where('key', $key)->where('tenant_scope_id', $scopeId);
        if ($query->exists()) {
            $query->update(['value' => $value, 'updated_by' => $actorId, 'updated_at' => now()]);
            return;
        }

        DB::table('billing_runtime_settings')->insert([
            'tenant_id' => $tenantId,
            'tenant_scope_id' => $scopeId,
            'key' => $key,
            'value' => $value,
            'updated_by' => $actorId,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function forget(string $key, int $actorId, int $tenantId): void
    {
        DB::table('billing_runtime_settings')->where('key', $key)->where('tenant_scope_id', $tenantId)->delete();
    }
}
