<?php

namespace App\Http\Controllers\Api\v1\Courses;

use App\Http\Controllers\Controller;
use App\Http\Resources\CourseResource;
use App\Models\Course;
use App\Repositories\CourseRepository;
use App\Repositories\CourseSectionRepository;
use App\Services\Courses\CourseService;
use App\Services\Instructors\InstructorCourseAuthorization;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

class CourseController extends Controller
{
    public function __construct(
        private readonly CourseRepository $repository,
        private readonly CourseService $service,
    ) {}

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('viewAny', Course::class);

        $courses = $this->repository->list($request->all());

        return response()->json([
            'data' => CourseResource::collection($courses),
            'total' => $courses->total(),
            'per_page' => $courses->perPage(),
            'current_page' => $courses->currentPage(),
            'last_page' => $courses->lastPage(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('create', Course::class);

        $validated = $this->isInstructor($request)
            ? $this->validateInstructorCourse($request)
            : $this->validateCourse($request);
        if (array_key_exists('primary_instructor_tenant_user_id', $validated)) {
            Gate::authorize('assignInstructors', new Course(['tenant_id' => currentTenant()->id]));
        }
        $course = $this->service->create(currentTenant(), currentTenantUser(), $validated);

        return response()->json([
            'message' => 'Course created successfully.',
            'data' => new CourseResource($course),
        ], 201);
    }

    public function show(Course $course): JsonResponse
    {
        abort_if($course->tenant_id !== currentTenant()->id, 404);
        Gate::authorize('view', $course);

        return response()->json([
            'data' => new CourseResource($course->loadMissing(['creator.user', 'instructors.membership.user', 'tags', 'settings'])->loadCount(['enrollments', 'sections', 'lessons'])),
        ]);
    }

    public function update(Request $request, Course $course): JsonResponse
    {
        abort_if($course->tenant_id !== currentTenant()->id, 404);
        Gate::authorize('update', $course);

        $validated = $this->isInstructor($request)
            ? $this->validateInstructorCourse($request, true)
            : $this->validateCourse($request, true);
        if (array_key_exists('primary_instructor_tenant_user_id', $validated)) {
            Gate::authorize('assignInstructors', $course);
        }
        $course = $this->service->update(currentTenant(), $course, $validated);

        return response()->json([
            'message' => 'Course updated successfully.',
            'data' => new CourseResource($course),
        ]);
    }

    public function destroy(Course $course): JsonResponse
    {
        abort_if($course->tenant_id !== currentTenant()->id, 404);
        Gate::authorize('delete', $course);

        $this->repository->delete($course);

        return response()->json(['message' => 'Course deleted successfully.']);
    }

    public function assignInstructor(Request $request, Course $course): JsonResponse
    {
        abort_if($course->tenant_id !== currentTenant()->id, 404);
        Gate::authorize('assignInstructors', $course);

        $validated = $request->validate([
            'tenant_user_id' => [
                'present',
                'nullable',
                'integer',
                Rule::exists('tenant_users', 'id')
                    ->where('tenant_id', currentTenant()->id)
                    ->where('status', 'active'),
            ],
        ]);

        $course = $this->service->update(currentTenant(), $course, [
            'primary_instructor_tenant_user_id' => $validated['tenant_user_id'] ?? null,
        ]);

        return response()->json([
            'message' => 'Course instructor assignment updated.',
            'data' => new CourseResource($course),
        ]);
    }

    public function updateStatus(Request $request, Course $course): JsonResponse
    {
        abort_if($course->tenant_id !== currentTenant()->id, 404);

        $validated = $request->validate([
            'status' => ['required', Rule::in(['draft', 'review', 'published', 'archived'])],
        ]);

        if ($validated['status'] === 'published') {
            Gate::authorize('publish', $course);
        } elseif ($validated['status'] === 'archived') {
            Gate::authorize('archive', $course);
        } else {
            Gate::authorize('update', $course);
        }

        $course = $this->service->changeStatus($course, $validated['status']);

        return response()->json([
            'message' => 'Course status updated.',
            'data' => new CourseResource($course),
        ]);
    }

    public function publish(Course $course): JsonResponse
    {
        abort_if($course->tenant_id !== currentTenant()->id, 404);
        Gate::authorize('publish', $course);

        $course = $this->service->publish($course);

        return response()->json([
            'message' => 'Course published successfully.',
            'data' => new CourseResource($course),
        ]);
    }

    public function archive(Course $course): JsonResponse
    {
        abort_if($course->tenant_id !== currentTenant()->id, 404);
        Gate::authorize('archive', $course);

        $course = $this->service->archive($course);

        return response()->json([
            'message' => 'Course archived successfully.',
            'data' => new CourseResource($course),
        ]);
    }

    public function restore(Course $course): JsonResponse
    {
        abort_if($course->tenant_id !== currentTenant()->id, 404);
        Gate::authorize('update', $course);

        $course = $this->service->restore($course);

        return response()->json([
            'message' => 'Course restored successfully.',
            'data' => new CourseResource($course),
        ]);
    }

    public function duplicate(Request $request, Course $course): JsonResponse
    {
        abort_if($course->tenant_id !== currentTenant()->id, 404);
        if ($this->isInstructor($request)) {
            abort_unless(app(InstructorCourseAuthorization::class)
                ->canAccessCourse($request->user(), $course), 403);
        }
        Gate::authorize('create', Course::class);

        $newCourse = $this->service->duplicate($course, currentTenantUser());

        return response()->json([
            'message' => 'Course duplicated successfully.',
            'data' => new CourseResource($newCourse),
        ], 201);
    }

    public function feature(Course $course): JsonResponse
    {
        abort_if($course->tenant_id !== currentTenant()->id, 404);
        Gate::authorize('feature', $course);

        $course = $this->service->toggleFeatured($course);

        return response()->json([
            'message' => $course->featured ? 'Course featured.' : 'Course unfeatured.',
            'data' => new CourseResource($course),
        ]);
    }

    /**
     * @return array<int, int>
     */
    private function validatedBulkIds(Request $request): array
    {
        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:500'],
            'ids.*' => ['integer', 'distinct'],
        ]);

        return array_map('intval', array_values($validated['ids']));
    }

    public function bulkPublish(Request $request): JsonResponse
    {
        $ids = $this->validatedBulkIds($request);
        $count = $this->bulkApply(
            $ids,
            'publish',
            fn (Course $course) => $this->service->publish($course),
        );

        return response()->json([
            'message' => "{$count} course(s) published.",
            'count' => $count,
            'requested' => count($ids),
        ]);
    }

    public function bulkArchive(Request $request): JsonResponse
    {
        $ids = $this->validatedBulkIds($request);
        $count = $this->bulkApply(
            $ids,
            'archive',
            fn (Course $course) => $this->service->archive($course),
        );

        return response()->json([
            'message' => "{$count} course(s) archived.",
            'count' => $count,
            'requested' => count($ids),
        ]);
    }

    public function bulkRestore(Request $request): JsonResponse
    {
        $ids = $this->validatedBulkIds($request);
        $count = $this->bulkApply(
            $ids,
            'update',
            fn (Course $course) => $this->service->restore($course),
        );

        return response()->json([
            'message' => "{$count} course(s) restored.",
            'count' => $count,
            'requested' => count($ids),
        ]);
    }

    public function bulkDelete(Request $request): JsonResponse
    {
        $ids = $this->validatedBulkIds($request);
        $count = $this->bulkApply(
            $ids,
            'delete',
            fn (Course $course) => $this->repository->delete($course),
        );

        return response()->json([
            'message' => "{$count} course(s) deleted.",
            'count' => $count,
            'requested' => count($ids),
        ]);
    }

    public function bulkFeature(Request $request): JsonResponse
    {
        $ids = $this->validatedBulkIds($request);
        $count = $this->bulkApply(
            $ids,
            'feature',
            fn (Course $course) => $this->service->toggleFeatured($course),
        );

        return response()->json([
            'message' => "{$count} course(s) toggled as featured.",
            'count' => $count,
            'requested' => count($ids),
        ]);
    }

    /**
     * Apply a gate-guarded, best-effort operation to every selected course.
     * Skipped courses (no permission or invalid status transition) never
     * abort the batch.
     *
     * @param  array<int, int>  $ids
     * @param  callable(Course): void  $operation
     */
    private function bulkApply(array $ids, string $ability, callable $operation): int
    {
        $count = 0;

        foreach ($this->repository->findByIds($ids) as $course) {
            if (! Gate::allows($ability, $course)) {
                continue;
            }
            try {
                $operation($course);
                $count++;
            } catch (ValidationException) {
                // Status transition not allowed (e.g. already published).
            } catch (Throwable) {
                // Best-effort bulk operation: never abort the whole batch.
            }
        }

        return $count;
    }

    public function metrics(): JsonResponse
    {
        Gate::authorize('viewAny', Course::class);

        return response()->json([
            'data' => [
                'totalCourses' => $this->repository->countByStatus('draft')
                    + $this->repository->countByStatus('review')
                    + $this->repository->countByStatus('published')
                    + $this->repository->countByStatus('archived'),
                'published' => $this->repository->countByStatus('published'),
                'draft' => $this->repository->countByStatus('draft'),
                'archived' => $this->repository->countByStatus('archived'),
                'revenue' => $this->repository->sumRevenue(),
                'enrollments' => $this->repository->countEnrollmentsTotal(),
                'avgRating' => $this->repository->avgRating(),
                'completionRate' => $this->repository->completionRate(),
                'featured' => $this->repository->countFeatured(),
                'totalSections' => (new CourseSectionRepository)->countTotal(),
            ],
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        Gate::authorize('viewAny', Course::class);

        $courses = $this->repository->listAll($request->all());

        $headers = [
            'Content-Type' => 'text/csv; charset=utf-8',
            'Content-Disposition' => 'attachment; filename="courses_'.now()->format('Y-m-d').'.csv"',
        ];

        $callback = function () use ($courses): void {
            $handle = fopen('php://output', 'wb');
            fwrite($handle, "\xEF\xBB\xBF");

            fputcsv($handle, [
                'Title', 'Slug', 'Status', 'Visibility', 'Difficulty',
                'Language', 'Duration', 'Price', 'Currency',
                'Instructor', 'Category', 'Students', 'Featured',
                'Published At', 'Created At',
            ]);

            foreach ($courses as $course) {
                fputcsv($handle, [
                    $course->title,
                    $course->slug,
                    $course->status,
                    $course->visibility,
                    $course->difficulty,
                    $course->language,
                    $course->duration,
                    $course->price_amount,
                    $course->price_currency,
                    $course->primaryInstructor?->user?->name,
                    $course->categories->first()?->name,
                    $course->enrollments_count,
                    $course->featured ? 'Yes' : 'No',
                    $course->published_at?->toIso8601String(),
                    $course->created_at->toIso8601String(),
                ]);
            }

            fclose($handle);
        };

        return new StreamedResponse($callback, 200, $headers);
    }

    private function validateCourse(Request $request, bool $partial = false): array
    {
        $required = $partial ? 'sometimes' : 'required';

        return $request->validate([
            'title' => [$required, 'string', 'max:255'],
            'slug' => ['sometimes', 'string', 'max:255', 'alpha_dash:ascii'],
            'subtitle' => ['nullable', 'string', 'max:255'],
            'short_description' => ['nullable', 'string', 'max:500'],
            'description' => ['nullable', 'string'],
            'full_description' => ['nullable', 'string'],
            'thumbnail_path' => ['nullable', 'string', 'max:2048'],
            'cover_image_path' => ['nullable', 'string', 'max:2048'],
            'primary_instructor_tenant_user_id' => ['sometimes', 'integer'],
            'delivery_mode' => ['sometimes', Rule::in(\App\Models\Course::DELIVERY_MODES)],
            'visibility' => ['sometimes', Rule::in(['private', 'public', 'unlisted'])],
            'difficulty' => ['sometimes', Rule::in(['beginner', 'intermediate', 'advanced', 'all_levels'])],
            'educational_stage_id' => ['sometimes', 'nullable', 'integer', Rule::exists('educational_stages', 'id')->where('tenant_id', currentTenant()->id)],
            'language' => ['sometimes', 'string', 'max:10'],
            'duration' => ['nullable', 'integer', 'min:0'],
            'pricing_type' => ['sometimes', Rule::in(['free', 'one_time', 'subscription'])],
            'price_amount' => ['nullable', 'integer', 'min:0'],
            'price_currency' => ['nullable', 'string', 'size:3'],
            'discount_price' => ['nullable', 'integer', 'min:0'],
            'regional_prices' => ['sometimes', 'array'],
            'default_regional_price' => ['sometimes', 'nullable', 'array'],
            'enrollment_limit' => ['nullable', 'integer', 'min:0'],
            'start_date' => ['nullable', 'date'],
            'end_date' => ['nullable', 'date', 'after:start_date'],
            'certificate_enabled' => ['sometimes', 'boolean'],
            'featured' => ['sometimes', 'boolean'],
            'seo_title' => ['nullable', 'string', 'max:255'],
            'seo_description' => ['nullable', 'string', 'max:500'],
            'seo_keywords' => ['nullable', 'string', 'max:500'],
            'requirements' => ['nullable', 'array'],
            'requirements.*' => ['string', 'max:500'],
            'learning_outcomes' => ['nullable', 'array'],
            'learning_outcomes.*' => ['string', 'max:500'],
            'target_audience' => ['nullable', 'array'],
            'target_audience.*' => ['string', 'max:500'],
            'category_ids' => ['sometimes', 'array'],
            'category_ids.*' => ['integer'],
            'tag_ids' => ['sometimes', 'array'],
            'tag_ids.*' => ['integer'],
        ]);
    }

    private function validateInstructorCourse(Request $request, bool $partial = false): array
    {
        $rules = $this->courseRules($partial);
        unset($rules['primary_instructor_tenant_user_id']);

        $unsupported = array_diff(array_keys($request->all()), array_keys($rules));
        if ($unsupported !== []) {
            throw ValidationException::withMessages(array_fill_keys(
                $unsupported,
                'This field cannot be changed by instructors.',
            ));
        }

        return $request->validate($rules);
    }

    private function courseRules(bool $partial = false): array
    {
        $required = $partial ? 'sometimes' : 'required';

        return [
            'title' => [$required, 'string', 'max:255'],
            'slug' => ['sometimes', 'string', 'max:255', 'alpha_dash:ascii'],
            'subtitle' => ['nullable', 'string', 'max:255'],
            'short_description' => ['nullable', 'string', 'max:500'],
            'description' => ['nullable', 'string'],
            'full_description' => ['nullable', 'string'],
            'thumbnail_path' => ['nullable', 'string', 'max:2048'],
            'cover_image_path' => ['nullable', 'string', 'max:2048'],
            'primary_instructor_tenant_user_id' => ['sometimes', 'integer'],
            'delivery_mode' => ['sometimes', Rule::in(\App\Models\Course::DELIVERY_MODES)],
            'visibility' => ['sometimes', Rule::in(['private', 'public', 'unlisted'])],
            'difficulty' => ['sometimes', Rule::in(['beginner', 'intermediate', 'advanced', 'all_levels'])],
            'educational_stage_id' => ['sometimes', 'nullable', 'integer', Rule::exists('educational_stages', 'id')->where('tenant_id', currentTenant()->id)],
            'language' => ['sometimes', 'string', 'max:10'],
            'duration' => ['nullable', 'integer', 'min:0'],
            'pricing_type' => ['sometimes', Rule::in(['free', 'one_time', 'subscription'])],
            'price_amount' => ['nullable', 'integer', 'min:0'],
            'price_currency' => ['nullable', 'string', 'size:3'],
            'discount_price' => ['nullable', 'integer', 'min:0'],
            'regional_prices' => ['sometimes', 'array'],
            'default_regional_price' => ['sometimes', 'nullable', 'array'],
            'enrollment_limit' => ['nullable', 'integer', 'min:0'],
            'start_date' => ['nullable', 'date'],
            'end_date' => ['nullable', 'date', 'after:start_date'],
            'certificate_enabled' => ['sometimes', 'boolean'],
            'featured' => ['sometimes', 'boolean'],
            'seo_title' => ['nullable', 'string', 'max:255'],
            'seo_description' => ['nullable', 'string', 'max:500'],
            'seo_keywords' => ['nullable', 'string', 'max:500'],
            'requirements' => ['nullable', 'array'],
            'requirements.*' => ['string', 'max:500'],
            'learning_outcomes' => ['nullable', 'array'],
            'learning_outcomes.*' => ['string', 'max:500'],
            'target_audience' => ['nullable', 'array'],
            'target_audience.*' => ['string', 'max:500'],
            'category_ids' => ['sometimes', 'array'],
            'category_ids.*' => ['integer'],
            'tag_ids' => ['sometimes', 'array'],
            'tag_ids.*' => ['integer'],
        ];
    }

    private function isInstructor(Request $request): bool
    {
        return app(InstructorCourseAuthorization::class)
            ->isInstructorAccount($request->user(), currentTenant());
    }
}
