<?php

namespace App\Policies;

use App\Models\Course;
use App\Models\Tenant;
use App\Models\User;
use App\Services\Authorization\TenantAuthorizationService;
use App\Services\Instructors\InstructorCourseAuthorization;
use App\Services\Instructors\InstructorFeature;

class CoursePolicy
{
    public function viewAny(User $user): bool
    {
        return $this->auth()->hasPermission($user, currentTenant(), 'courses.view');
    }

    public function view(User $user, Course $course): bool
    {
        if ($course->tenant_id !== currentTenant()->id) {
            return $this->isAssignedInstructor($user, $course)
                && $this->auth()->hasPermission($user, currentTenant(), 'courses.update');
        }

        if ($this->auth()->hasPermission($user, currentTenant(), 'courses.view')) {
            return true;
        }

        return $course->status === 'published'
            && in_array($course->visibility, ['public', 'enrolled_only'], true)
            && $this->auth()->hasPermission($user, currentTenant(), 'courses.view');
    }

    public function create(User $user): bool
    {
        $membership = $this->auth()->membershipFor($user, currentTenant());
        if (app(InstructorFeature::class)->isEnabled(currentTenant())
            && $membership?->roles()->where('roles.slug', 'instructor')->exists()) {
            return app(InstructorCourseAuthorization::class)->membership($user, currentTenant()) !== null
                && $this->auth()->hasPermission($user, currentTenant(), 'courses.create');
        }

        return $this->auth()->hasPermission($user, currentTenant(), 'courses.create');
    }

    public function update(User $user, Course $course): bool
    {
        if ($course->tenant_id !== currentTenant()->id) {
            return false;
        }

        if (! $this->auth()->hasRole($user, currentTenant(), 'instructor')) {
            return $this->auth()->hasPermission($user, currentTenant(), 'courses.update');
        }

        return $this->isAssignedInstructor($user, $course)
            && $this->auth()->hasPermission($user, currentTenant(), 'courses.update');
    }

    public function publish(User $user, Course $course): bool
    {
        if ($course->tenant_id !== currentTenant()->id) {
            return false;
        }

        if (! $this->auth()->hasRole($user, currentTenant(), 'instructor')) {
            return $this->auth()->hasPermission($user, currentTenant(), 'courses.publish');
        }

        return $this->isAssignedInstructor($user, $course)
            && $this->auth()->hasPermission($user, currentTenant(), 'courses.update');
    }

    public function delete(User $user, Course $course): bool
    {
        if ($course->tenant_id !== currentTenant()->id) {
            return false;
        }

        if (! $this->auth()->hasRole($user, currentTenant(), 'instructor')) {
            return $this->auth()->hasPermission($user, currentTenant(), 'courses.delete');
        }

        return app(InstructorFeature::class)->isEnabled(currentTenant())
            && $this->isAssignedInstructor($user, $course)
            && $this->auth()->hasPermission($user, currentTenant(), 'courses.update');
    }

    public function archive(User $user, Course $course): bool
    {
        return $this->update($user, $course);
    }

    public function feature(User $user, Course $course): bool
    {
        return $course->tenant_id === currentTenant()->id
            && ((! $this->auth()->hasRole($user, currentTenant(), 'instructor')
                    && $this->auth()->hasPermission($user, currentTenant(), 'courses.feature'))
                || ($this->isAssignedInstructor($user, $course)
                    && $this->auth()->hasPermission($user, currentTenant(), 'courses.update')));
    }

    public function assignInstructors(User $user, Course $course): bool
    {
        return $course->tenant_id === currentTenant()->id
            && ! $this->auth()->hasRole($user, currentTenant(), 'instructor')
            && $this->auth()->hasPermission($user, currentTenant(), 'courses.assign_instructors');
    }

    public function manageSettings(User $user, Course $course): bool
    {
        if ($course->tenant_id !== currentTenant()->id) {
            return false;
        }

        if (! $this->auth()->hasRole($user, currentTenant(), 'instructor')) {
            return $this->auth()->hasPermission($user, currentTenant(), 'courses.manage_settings');
        }

        return false;
    }

    private function isTenantOperator(User $user, Tenant $tenant): bool
    {
        return $this->auth()->hasRole($user, $tenant, 'tenant_owner')
            || $this->auth()->hasRole($user, $tenant, 'admin');
    }

    private function isAssignedInstructor(User $user, Course $course): bool
    {
        if (app(InstructorFeature::class)->isEnabled(currentTenant())) {
            return app(InstructorCourseAuthorization::class)->canAccessCourse($user, $course);
        }

        $membership = $this->auth()->membershipFor($user, currentTenant());

        if (! $membership || $membership->status !== 'active') {
            return false;
        }

        if (app(InstructorCourseAuthorization::class)->legacyInstructorAccessRevoked($user, $course, $membership)) {
            return false;
        }

        return $course->created_by_tenant_user_id === $membership->id
            || $course->primary_instructor_tenant_user_id === $membership->id
            || $course->instructors()->where('tenant_user_id', $membership->id)->exists();
    }

    private function auth(): TenantAuthorizationService
    {
        return app(TenantAuthorizationService::class);
    }
}
