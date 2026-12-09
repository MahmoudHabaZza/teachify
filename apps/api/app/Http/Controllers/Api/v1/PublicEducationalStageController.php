<?php

namespace App\Http\Controllers\Api\v1;

use App\Http\Controllers\Controller;
use App\Models\Course;
use App\Models\EducationalStage;
use App\Models\TenantSetting;
use App\Services\Education\EducationFeatures;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class PublicEducationalStageController extends Controller
{
    public function __construct(private readonly EducationFeatures $features) {}

    public function index(): JsonResponse
    {
        if (! $this->features->stagesEnabled()) {
            return response()->json(['items' => [], 'section' => null]);
        }
        $tenantId = currentTenant()->id;

        $items = EducationalStage::query()
            ->where('tenant_id', $tenantId)
            ->active()
            ->orderBy('sort_order')
            ->orderBy('created_at', 'asc')
            ->get(['id', 'name', 'description', 'image', 'link'])
            ->map(fn (EducationalStage $stage) => [
                'id' => $stage->id,
                'name' => $stage->name,
                'description' => $stage->description,
                'image' => $stage->image,
                'link' => $stage->link,
            ]);

        $setting = TenantSetting::query()
            ->where('tenant_id', $tenantId)
            ->where('group', 'homepage')
            ->first();

        $section = $setting?->values['educationalStages'] ?? null;

        return response()->json([
            'items' => $items,
            'section' => is_array($section) ? $section : null,
        ]);
    }

    public function stats(): JsonResponse
    {
        if (! $this->features->stagesEnabled()) {
            return response()->json(['items' => []]);
        }
        $tenantId = currentTenant()->id;

        $stageIds = EducationalStage::query()
            ->where('tenant_id', $tenantId)
            ->active()
            ->orderBy('sort_order')
            ->orderBy('created_at', 'asc')
            ->pluck('id');

        if ($stageIds->isEmpty()) {
            return response()->json(['items' => []]);
        }

        $courses = Course::query()
            ->where('tenant_id', $tenantId)
            ->where('status', 'published')
            ->where('visibility', 'public')
            ->whereIn('educational_stage_id', $stageIds);

        $coursesByStage = (clone $courses)
            ->select('educational_stage_id', DB::raw('COUNT(*) as aggregate'))
            ->groupBy('educational_stage_id')
            ->pluck('aggregate', 'educational_stage_id');

        $teachersByStage = (clone $courses)
            ->whereNotNull('primary_instructor_tenant_user_id')
            ->select(
                'educational_stage_id',
                DB::raw('COUNT(DISTINCT primary_instructor_tenant_user_id) as aggregate'),
            )
            ->groupBy('educational_stage_id')
            ->pluck('aggregate', 'educational_stage_id');

        $items = $stageIds->map(fn ($id) => [
            'id' => (int) $id,
            'coursesCount' => (int) ($coursesByStage[$id] ?? 0),
            'teachersCount' => (int) ($teachersByStage[$id] ?? 0),
        ])->values();

        return response()->json([
            'items' => $items,
        ]);
    }
}
