<?php

namespace App\Services\Education;

use App\Models\Course;
use App\Models\SeoContent;
use App\Models\Subject;
use App\Models\Tenant;
use App\Repositories\TenantRepository;
use Illuminate\Support\Facades\DB;

/**
 * Applies tenant-admin changes to the optional education modules.
 *
 * The schema is shared between tenants, so "enabling" a module means flipping
 * the tenant flag (the tables are already present from the global migrations).
 * Disabling purges only that tenant's data and detaches it from courses. The
 * educational_stages rows are deliberately kept: they also back the dynamic
 * "educational levels" section on the homepage, which is never removed.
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

        DB::transaction(function () use ($tenant, $current, $next): void {
            if ($current[EducationFeatures::STAGES] && ! $next[EducationFeatures::STAGES]) {
                // Detach courses from stages but keep the rows that feed the
                // dynamic homepage "educational levels" section.
                Course::query()
                    ->where('tenant_id', $tenant->id)
                    ->update(['educational_stage_id' => null]);

                SeoContent::query()
                    ->where('tenant_id', $tenant->id)
                    ->where('content_type', 'stage')
                    ->forceDelete();
            }

            if ($current[EducationFeatures::SUBJECTS] && ! $next[EducationFeatures::SUBJECTS]) {
                Course::query()
                    ->where('tenant_id', $tenant->id)
                    ->update(['subject_id' => null]);

                SeoContent::query()
                    ->where('tenant_id', $tenant->id)
                    ->where('content_type', 'subject')
                    ->forceDelete();

                Subject::query()
                    ->where('tenant_id', $tenant->id)
                    ->forceDelete();
            }

            $tenant->feature_flags = array_merge($tenant->feature_flags ?? [], $next);
            $tenant->save();
        });

        $this->tenants->forget($tenant->id);
        $tenant->refresh();

        return $this->features->flags($tenant);
    }
}
