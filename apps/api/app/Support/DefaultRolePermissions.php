<?php

namespace App\Support;

use App\Models\Permission;
use App\Models\Role;
use App\Models\Tenant;
use App\Services\Authorization\PermissionService;
use Illuminate\Support\Str;

class DefaultRolePermissions
{
    /**
     * The canonical role -> permission mapping applied to every tenant,
     * whether it is created through the platform provisioning flow or the
     * identity seeder. Keep this list in sync with the platform feature set.
     *
     * @return array<string, list<string>>
     */
    public static function catalog(): array
    {
        $catalog = [
            'tenant_owner' => [
                'tenant.manage',
                'education_features.manage',
                'news.manage',
                'stages.manage',
                'subjects.manage',
                'users.view',
                'users.invite',
                'users.manage',
                'roles.view',
                'roles.assign',
                'permissions.manage',
                'categories.view',
                'categories.create',
                'categories.update',
                'categories.delete',
                'categories.restore',
                'categories.feature',
                'categories.activate',
                'courses.view',
                'courses.create',
                'courses.update',
                'courses.publish',
                'courses.archive',
                'courses.delete',
                'courses.assign_instructors',
                'courses.manage_settings',
                'enrollments.view',
                'enrollments.manage',
                'certificates.view',
                'analytics.view',
                'modules.view',
                'modules.create',
                'modules.update',
                'modules.delete',
                'modules.publish',
                'modules.archive',
                'modules.feature',
                'modules.reorder',
                'sections.view',
                'sections.create',
                'sections.update',
                'sections.delete',
                'sections.publish',
                'sections.feature',
                'sections.reorder',
                'lessons.view',
                'lessons.create',
                'lessons.update',
                'lessons.delete',
                'lessons.publish',
                'lessons.archive',
                'lessons.feature',
                'lessons.reorder',
                'questions.view',
                'questions.create',
                'questions.update',
                'questions.delete',
                'questions.publish',
                'questions.archive',
                'questions.restore',
                'exams.view',
                'exams.create',
                'exams.update',
                'exams.delete',
                'exams.publish',
                'exams.archive',
                'exams.restore',
                'banks.view',
                'banks.create',
                'banks.update',
                'banks.delete',
                'banks.archive',
                'banks.restore',
                'question-categories.view',
                'question-categories.create',
                'question-categories.update',
                'question-categories.delete',
                'question-categories.restore',
                'media.view',
                'media.create',
                'media.update',
                'media.delete',
                'media.upload',
                'media.download',
                'media.archive',
                'media.manage',
                'recharge-codes.manage',
                'payment-gateway.manage',
                'seo.view',
                'seo.create',
                'seo.update',
                'seo.publish',
                'seo.delete',
                'seo.manage_settings',
            ],
            'admin' => [
                'education_features.manage',
                'users.view',
                'users.invite',
                'users.manage',
                'roles.view',
                'roles.assign',
                'permissions.manage',
                'categories.view',
                'categories.create',
                'categories.update',
                'categories.delete',
                'categories.restore',
                'categories.feature',
                'categories.activate',
                'courses.view',
                'courses.create',
                'courses.update',
                'courses.publish',
                'courses.archive',
                'courses.delete',
                'courses.assign_instructors',
                'courses.manage_settings',
                'enrollments.view',
                'enrollments.manage',
                'certificates.view',
                'analytics.view',
                'modules.view',
                'modules.create',
                'modules.update',
                'modules.delete',
                'modules.publish',
                'modules.archive',
                'modules.feature',
                'modules.reorder',
                'sections.view',
                'sections.create',
                'sections.update',
                'sections.delete',
                'sections.publish',
                'sections.feature',
                'sections.reorder',
                'lessons.view',
                'lessons.create',
                'lessons.update',
                'lessons.delete',
                'lessons.publish',
                'lessons.archive',
                'lessons.feature',
                'lessons.reorder',
                'questions.view',
                'questions.create',
                'questions.update',
                'questions.delete',
                'questions.publish',
                'questions.archive',
                'questions.restore',
                'exams.view',
                'exams.create',
                'exams.update',
                'exams.delete',
                'exams.publish',
                'exams.archive',
                'exams.restore',
                'banks.view',
                'banks.create',
                'banks.update',
                'banks.delete',
                'banks.archive',
                'banks.restore',
                'question-categories.view',
                'question-categories.create',
                'question-categories.update',
                'question-categories.delete',
                'question-categories.restore',
                'news.manage',
                'stages.manage',
                'subjects.manage',
                'media.view',
                'media.create',
                'media.update',
                'media.delete',
                'media.upload',
                'media.download',
                'media.archive',
                'media.manage',
                'recharge-codes.manage',
                'payment-gateway.manage',
                'seo.view',
                'seo.create',
                'seo.update',
                'seo.publish',
                'seo.delete',
                'seo.manage_settings',
            ],
            'instructor' => [
                'categories.view',
                'courses.view',
                'courses.create',
                'courses.update',
                'enrollments.view',
                'certificates.view',
                'modules.view',
                'modules.create',
                'modules.update',
                'modules.reorder',
                'sections.view',
                'sections.create',
                'sections.update',
                'sections.reorder',
                'lessons.view',
                'lessons.create',
                'lessons.update',
                'questions.view',
                'questions.create',
                'questions.update',
                'exams.view',
                'exams.create',
                'exams.update',
                'banks.view',
                'question-categories.view',
                'media.view',
                'media.upload',
                'media.download',
                'seo.view',
                'seo.create',
                'seo.update',
                'blog.view',
                'blog.create',
                'blog.update',
                'activity-log.view',
                'audit-log.view',
            ],
            'student' => [
                'categories.view',
                'courses.view',
                'enrollments.view',
                'modules.view',
                'sections.view',
                'lessons.view',
                'exams.view',
                'banks.view',
                'question-categories.view',
                'media.view',
            ],
        ];

        $managedContent = [
            'blog.view', 'blog.create', 'blog.update', 'blog.delete',
            'services.view', 'services.create', 'services.update', 'services.delete',
            'activity-log.view', 'audit-log.view',
        ];
        array_push($catalog['tenant_owner'], ...$managedContent);
        array_push($catalog['admin'], ...$managedContent);

        return $catalog;
    }

    /**
     * @return list<string>
     */
    public static function allPermissionSlugs(): array
    {
        return collect(self::catalog())
            ->flatten()
            ->merge(self::extendedPermissionSlugs())
            ->unique()
            ->values()
            ->all();
    }

    /** Seed the fine-grained permissions for modules surfaced in the tenant dashboard. */
    public static function ensurePermissionRecords(?Tenant $tenant = null): void
    {
        $permissions = collect(self::allPermissionSlugs())->mapWithKeys(function (string $slug): array {
            $permission = Permission::updateOrCreate(
                ['slug' => $slug],
                ['name' => Str::headline(str_replace('.', ' ', $slug)), 'description' => null],
            );

            return [$slug => $permission];
        });

        $tenant ??= currentTenant();
        foreach (['tenant_owner', 'admin'] as $roleSlug) {
            $role = Role::query()->where('tenant_id', $tenant->id)->where('slug', $roleSlug)->first();
            if ($role) {
                $role->permissions()->syncWithoutDetaching(
                    $permissions->only(['blog.view', 'blog.create', 'blog.update', 'blog.delete', 'services.view', 'services.create', 'services.update', 'services.delete', 'activity-log.view', 'audit-log.view'])->pluck('id')->all(),
                );
            }
        }

        app(PermissionService::class)->clearAllUserCaches($tenant->id);
    }

    /** @return list<string> */
    private static function extendedPermissionSlugs(): array
    {
        return [
            'blog.view', 'blog.create', 'blog.update', 'blog.delete',
            'services.view', 'services.create', 'services.update', 'services.delete',
            'activity-log.view', 'audit-log.view',
        ];
    }

    /**
     * Ensure every tenant's default roles carry the canonical permission set
     * and clear the affected user permission caches. Idempotent: safe to run
     * repeatedly and for tenants that are already in sync.
     */
    public static function syncAllTenants(): void
    {
        $permissions = collect(self::allPermissionSlugs())
            ->mapWithKeys(fn (string $slug) => [
                $slug => Permission::updateOrCreate(
                    ['slug' => $slug],
                    [
                        'name' => Str::headline(str_replace('.', ' ', $slug)),
                        'description' => null,
                    ],
                ),
            ]);

        $permissionService = app(PermissionService::class);

        Tenant::query()->each(function (Tenant $tenant) use ($permissions, $permissionService): void {
            foreach (self::catalog() as $roleSlug => $permissionSlugs) {
                $role = Role::updateOrCreate(
                    [
                        'tenant_id' => $tenant->id,
                        'slug' => $roleSlug,
                    ],
                    [
                        'name' => Str::headline(str_replace('_', ' ', $roleSlug)),
                    ],
                );

                $role->permissions()->sync(
                    $permissions->only($permissionSlugs)->pluck('id')->all(),
                );
            }

            $permissionService->clearAllUserCaches($tenant->id);
        });
    }
}
