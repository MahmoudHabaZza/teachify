<?php

namespace App\Services\Education;

use App\Models\Tenant;

/**
 * Tenant-scoped switches for the optional "stages" and "subjects" modules.
 *
 * Both modules are considered enabled by default so existing tenants keep
 * their current behaviour until an admin explicitly disables them.
 */
class EducationFeatures
{
    public const STAGES = 'has_educational_stages';

    public const SUBJECTS = 'has_educational_subjects';

    public const FLAGS = [self::STAGES, self::SUBJECTS];

    /** @return array<string, bool> */
    public function flags(Tenant $tenant): array
    {
        $current = $tenant->feature_flags ?? [];

        return [
            self::STAGES => (bool) ($current[self::STAGES] ?? true),
            self::SUBJECTS => (bool) ($current[self::SUBJECTS] ?? true),
        ];
    }

    public function stagesEnabled(?Tenant $tenant = null): bool
    {
        $tenant ??= app()->bound('currentTenant') ? app('currentTenant') : null;

        if (! $tenant instanceof Tenant) {
            return true;
        }

        return $this->flags($tenant)[self::STAGES];
    }

    public function subjectsEnabled(?Tenant $tenant = null): bool
    {
        $tenant ??= app()->bound('currentTenant') ? app('currentTenant') : null;

        if (! $tenant instanceof Tenant) {
            return true;
        }

        return $this->flags($tenant)[self::SUBJECTS];
    }

    public function ensureSubjectsEnabled(?Tenant $tenant = null): void
    {
        abort_unless($this->subjectsEnabled($tenant), 404, 'Subjects are not enabled for this tenant.');
    }

    public function ensureStagesEnabled(?Tenant $tenant = null): void
    {
        abort_unless($this->stagesEnabled($tenant), 404, 'Educational stages are not enabled for this tenant.');
    }
}
