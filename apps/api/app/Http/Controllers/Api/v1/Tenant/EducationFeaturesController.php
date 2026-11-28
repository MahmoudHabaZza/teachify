<?php

namespace App\Http\Controllers\Api\v1\Tenant;

use App\Http\Controllers\Controller;
use App\Services\Education\EducationFeatureToggleService;
use App\Services\Education\EducationFeatures;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class EducationFeaturesController extends Controller
{
    public function __construct(
        private readonly EducationFeatureToggleService $toggle,
    ) {}

    public function index(): JsonResponse
    {
        Gate::authorize('education_features.manage');

        return response()->json([
            'flags' => $this->toggle->current(currentTenant()),
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        Gate::authorize('education_features.manage');

        $validated = $request->validate([
            EducationFeatures::STAGES => ['sometimes', 'boolean'],
            EducationFeatures::SUBJECTS => ['sometimes', 'boolean'],
        ]);

        return response()->json([
            'message' => 'تم حفظ إعدادات الميزات التعليمية.',
            'flags' => $this->toggle->update(currentTenant(), $validated),
        ]);
    }
}
