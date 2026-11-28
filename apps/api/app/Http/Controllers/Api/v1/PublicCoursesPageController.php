<?php

namespace App\Http\Controllers\Api\v1;

use App\Http\Controllers\Controller;
use App\Models\TenantSetting;
use Illuminate\Http\JsonResponse;

/**
 * Public endpoint for the courses catalog page design settings.
 *
 * Returns the teacher-configured layout stored under the "homepage"
 * settings group (values.coursesPage).
 */
class PublicCoursesPageController extends Controller
{
    public function index(): JsonResponse
    {
        $tenantId = currentTenant()->id;

        $setting = TenantSetting::query()
            ->where('tenant_id', $tenantId)
            ->where('group', 'homepage')
            ->first();

        $values = $setting?->values ?? [];
        $coursesPage = $values['coursesPage'] ?? null;

        return response()->json([
            'coursesPage' => $coursesPage,
        ]);
    }
}
