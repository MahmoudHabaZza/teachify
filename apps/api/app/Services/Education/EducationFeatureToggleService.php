<?php

namespace App\Services\Education;

use App\Models\Tenant;
use App\Repositories\TenantRepository;
use Illuminate\Support\Facades\DB;

/**
 * Applies tenant-admin changes to the optional education modules.
 *
 * The schema is shared between tenants, so "enabling" a module means flipping
 * the tenant flag (the tables are already present from the global migrations).
 * Disabling hides and blocks the module while preserving tenant data so the
 * same content and course relationships return when the module is enabled.
 */
class EducationFeatureToggleService
{
    public function __construct(
        private readonly EducationFeatures $features,
        private readonly TenantRepository $tenants,
    ) {}

    /** @return array<string, bool> */
    public function current(Tenant $tenant): array
    {
        return $this->features->flags($tenant);
    }

    /**
     * @param  array<string, mixed>  $requested
     * @return array<string, bool>
     */
    public function update(Tenant $tenant, array $requested): array
    {
        $current = $this->features->flags($tenant);
        $next = [
            EducationFeatures::STAGES => array_key_exists(EducationFeatures::STAGES, $requested)
                ? (bool) $requested[EducationFeatures::STAGES]
                : $current[EducationFeatures::STAGES],
            EducationFeatures::SUBJECTS => array_key_exists(EducationFeatures::SUBJECTS, $requested)
                ? (bool) $requested[EducationFeatures::SUBJECTS]
                : $current[EducationFeatures::SUBJECTS],
        ];

        DB::transaction(function () use ($tenant, $next): void {
            // Disabling an optional module only hides and blocks its UI/API.
            // Keep its rows and relationships so re-enabling restores everything.
            $tenant->feature_flags = array_merge($tenant->feature_flags ?? [], $next);
            $tenant->save();
        });

        $this->tenants->forget($tenant->id);
        $tenant->refresh();

        return $this->features->flags($tenant);
    }
}
