<?php

namespace App\Console\Commands;

use App\Models\TenantBunnySetting;
use App\Services\Billing\BunnyTenantSyncService;
use Illuminate\Console\Command;
use Throwable;

class AuditBunnyLibraryFeaturesCommand extends Command
{
    protected $signature = 'billing:bunny-audit-features';
    protected $description = 'Verify that no tenant library has an unapproved paid Bunny feature enabled.';

    public function handle(BunnyTenantSyncService $sync): int
    {
        $checked = 0;
        $violations = 0;
        $failures = 0;
        TenantBunnySetting::withoutGlobalScopes()->with(['tenant' => fn ($query) => $query->withoutGlobalScopes()])->chunkById(50, function ($settings) use ($sync, &$checked, &$violations, &$failures): void {
            foreach ($settings as $setting) {
                $previousTenant = app()->bound('currentTenant') ? app('currentTenant') : null;
                app()->instance('currentTenant', $setting->tenant);
                try {
                    $violations += $sync->auditLibraryFeatures($setting) ? 1 : 0;
                    $checked++;
                } catch (Throwable $exception) {
                    $failures++;
                    report($exception);
                    app(\App\Services\Billing\BillingAlertService::class)->raise((int) $setting->tenant_id, 'billable_feature_audit_failed', null, 'Bunny paid feature audit failed; keep tenant billing under review.', ['error' => $exception->getMessage()], 'critical');
                } finally {
                    if ($previousTenant) app()->instance('currentTenant', $previousTenant);
                    else app()->forgetInstance('currentTenant');
                }
            }
        });
        $this->info("Audited {$checked} Bunny libraries; tenants with violations={$violations}; failures={$failures}.");
        return $failures > 0 ? self::FAILURE : self::SUCCESS;
    }
}
