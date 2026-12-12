<?php

namespace App\Services\Billing;

use Illuminate\Support\Facades\DB;

class BillingMethodSettingsService
{
    public const DEFAULTS = ['manual' => true, 'voucher' => true, 'package' => true, 'postpaid' => false, 'gateway' => false];

    public function enabled(string $method, int $tenantId): bool
    {
        $tenant = DB::table('billing_method_settings')->where('tenant_scope_id', $tenantId)->where('method', $method)->value('enabled');
        if ($tenant !== null) return (bool) $tenant;
        $global = DB::table('billing_method_settings')->where('tenant_scope_id', 0)->where('method', $method)->value('enabled');
        return $global === null ? (self::DEFAULTS[$method] ?? false) : (bool) $global;
    }

    public function set(string $method, bool $enabled, ?int $tenantId, int $actorId): void
    {
        $scope = $tenantId ?? 0;
        DB::table('billing_method_settings')->updateOrInsert(
            ['tenant_scope_id' => $scope, 'method' => $method],
            ['tenant_id' => $tenantId, 'enabled' => $enabled, 'updated_by' => $actorId, 'updated_at' => now(), 'created_at' => now()],
        );
        DB::table('billing_payment_audits')->insert([
            'actor_id' => $actorId, 'tenant_id' => $tenantId, 'action' => 'method_setting_changed',
            'subject_type' => 'payment_method', 'subject_id' => $method,
            'data' => json_encode(['enabled' => $enabled, 'scope_id' => $scope], JSON_THROW_ON_ERROR), 'created_at' => now(),
        ]);
    }

    public function settingsFor(int $tenantId): array
    {
        return collect(self::DEFAULTS)->map(fn (bool $default, string $method): array => [
            'method' => $method, 'enabled' => $this->enabled($method, $tenantId), 'default' => $default,
            'tenant_override' => DB::table('billing_method_settings')->where('tenant_scope_id', $tenantId)->where('method', $method)->exists(),
        ])->values()->all();
    }
}
