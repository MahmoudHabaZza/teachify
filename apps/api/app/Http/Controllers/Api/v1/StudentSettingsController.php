<?php

namespace App\Http\Controllers\Api\v1;

use App\Http\Controllers\Controller;
use App\Models\TenantUser;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Student-owned preferences. Deliberately separate from the profile endpoint:
 * profile data is personal information (name, phone, address...), while these
 * settings only control how the learner experiences the platform.
 */
class StudentSettingsController extends Controller
{
    public function show(): JsonResponse
    {
        return response()->json([
            'data' => $this->formatSettings(app(TenantUser::class)),
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'timezone' => ['sometimes', 'required', 'string', 'max:64', 'timezone'],
            'locale' => ['sometimes', 'required', Rule::in(['ar'])],
        ]);

        $membership = app(TenantUser::class);
        $membership->fill($validated);
        $membership->save();

        return response()->json([
            'message' => 'تم حفظ الإعدادات بنجاح.',
            'data' => $this->formatSettings($membership),
        ]);
    }

    /**
     * @return array{locale: string, timezone: string}
     */
    private function formatSettings(TenantUser $membership): array
    {
        return [
            'locale' => $membership->locale ?: 'ar',
            'timezone' => $membership->timezone ?: 'UTC',
        ];
    }
}
