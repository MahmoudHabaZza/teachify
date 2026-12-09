<?php

namespace App\Http\Controllers\Api\v1\Tenant;

use App\Http\Controllers\Controller;
use App\Models\TenantProject;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class TenantProjectController extends Controller
{
    public function uploadImage(Request $request): JsonResponse
    {
        $tenant = currentTenant();
        $this->ensureEnabled($tenant->feature_flags ?? []);

        $validated = $request->validate([
            'file' => ['required', 'file', 'mimetypes:image/jpeg,image/png,image/webp,image/gif,image/avif', 'max:10240'],
        ]);

        $file = $validated['file'];
        $extension = match ($file->getMimeType()) {
            'image/jpeg' => 'jpg',
            'image/png' => 'png',
            'image/webp' => 'webp',
            'image/gif' => 'gif',
            'image/avif' => 'avif',
            default => throw new \RuntimeException('Unsupported project image type.'),
        };
        $path = Storage::disk('public')->putFileAs(
            'projects/'.$tenant->id,
            $file,
            Str::ulid().'.'.$extension,
            ['visibility' => 'public'],
        );

        if (! $path) {
            throw new \RuntimeException('Failed to store project image.');
        }

        return response()->json(['data' => ['url' => '/storage/'.$path]], 201);
    }

    public function index(): JsonResponse
    {
        $tenant = currentTenant();
        $this->ensureEnabled($tenant->feature_flags ?? []);
        Gate::authorize('tenant.manage');

        $projects = TenantProject::query()
            ->where('tenant_id', $tenant->id)
            ->with('creator.user:id,name')
            ->orderBy('sort_order')
            ->orderByDesc('created_at')
            ->get()
            ->map(fn (TenantProject $project): array => $this->present($project))
            ->values();

        return response()->json(['projects' => $projects]);
    }

    public function publicIndex(Request $request): JsonResponse
    {
        $tenant = currentTenant();
        $this->ensureEnabled($tenant->feature_flags ?? []);
        $limit = min(60, max(1, (int) $request->input('limit', 60)));

        $projects = TenantProject::query()
            ->where('tenant_id', $tenant->id)
            ->where('is_published', true)
            ->with('creator.user:id,name')
            ->orderBy('sort_order')
            ->orderByDesc('completed_at')
            ->orderByDesc('created_at')
            ->limit($limit)
            ->get()
            ->map(fn (TenantProject $project): array => $this->present($project))
            ->values();

        return response()->json(['projects' => $projects]);
    }

    public function publicShow(string $slug): JsonResponse
    {
        $tenant = currentTenant();
        $this->ensureEnabled($tenant->feature_flags ?? []);
        $project = TenantProject::query()
            ->where('tenant_id', $tenant->id)
            ->where('slug', $slug)
            ->where('is_published', true)
            ->with('creator.user:id,name')
            ->firstOrFail();

        return response()->json(['project' => $this->present($project)]);
    }

    public function store(Request $request): JsonResponse
    {
        $tenant = currentTenant();
        $this->ensureEnabled($tenant->feature_flags ?? []);
        Gate::authorize('tenant.manage');

        $validated = $this->validated($request, $tenant->id);
        $project = new TenantProject();
        $project->fill($validated);
        $project->tenant_id = $tenant->id;
        $project->created_by_tenant_user_id = currentTenantUser()?->id;
        $project->slug = $this->uniqueSlug($tenant->id, $validated['slug'] ?? null, $validated['title']);
        $project->save();
        $project->load('creator.user:id,name');

        return response()->json(['project' => $this->present($project)], 201);
    }

    public function update(Request $request, int $project): JsonResponse
    {
        $tenant = currentTenant();
        $this->ensureEnabled($tenant->feature_flags ?? []);
        Gate::authorize('tenant.manage');
        $record = TenantProject::query()->where('tenant_id', $tenant->id)->findOrFail($project);
        $validated = $this->validated($request, $tenant->id, $record->id);
        $record->fill($validated);
        if (array_key_exists('title', $validated) || array_key_exists('slug', $validated)) {
            $record->slug = $this->uniqueSlug($tenant->id, $validated['slug'] ?? null, $validated['title'] ?? $record->title, $record->id);
        }
        $record->save();
        $record->load('creator.user:id,name');

        return response()->json(['project' => $this->present($record)]);
    }

    public function destroy(int $project): JsonResponse
    {
        $tenant = currentTenant();
        $this->ensureEnabled($tenant->feature_flags ?? []);
        Gate::authorize('tenant.manage');
        $record = TenantProject::query()->where('tenant_id', $tenant->id)->findOrFail($project);
        $record->delete();

        return response()->json(['message' => 'Project moved to trash.']);
    }

    /** @return array<string, mixed> */
    private function validated(Request $request, int $tenantId, ?int $ignoreId = null): array
    {
        $this->normalizeCompletionDate($request);
        $uniqueSlug = Rule::unique('tenant_projects', 'slug')->where('tenant_id', $tenantId);
        if ($ignoreId !== null) {
            $uniqueSlug->ignore($ignoreId);
        }

        return $request->validate([
            'title' => ['required', 'string', 'max:180'],
            'slug' => ['nullable', 'string', 'max:200', 'alpha_dash:ascii', $uniqueSlug],
            'summary' => ['nullable', 'string', 'max:500'],
            'description' => ['nullable', 'string', 'max:30000'],
            'cover_image' => ['nullable', 'string', 'max:2048'],
            'gallery_images' => ['nullable', 'array', 'max:24'],
            'gallery_images.*' => ['required', 'string', 'max:2048'],
            'achievements' => ['nullable', 'array', 'max:20'],
            'achievements.*' => ['required', 'string', 'max:300'],
            'technologies' => ['nullable', 'array', 'max:30'],
            'technologies.*' => ['required', 'string', 'max:80'],
            'team_members' => ['nullable', 'array', 'max:20'],
            'team_members.*.name' => ['required', 'string', 'max:180'],
            'team_members.*.role' => ['nullable', 'string', 'max:180'],
            'client_name' => ['nullable', 'string', 'max:180'],
            'author_name' => ['nullable', 'string', 'max:180'],
            'project_url' => ['nullable', 'url', 'max:2048'],
            'completed_at' => ['nullable', 'date_format:Y-m-d'],
            'is_published' => ['sometimes', 'boolean'],
            'sort_order' => ['sometimes', 'integer', 'min:0', 'max:100000'],
        ]);
    }

    private function normalizeCompletionDate(Request $request): void
    {
        $value = $request->input('completed_at');
        if (! is_string($value) || trim($value) === '') {
            return;
        }

        $value = trim($value);
        foreach (['!Y-m-d', '!j-n-Y', '!j/n/Y'] as $format) {
            $date = \DateTimeImmutable::createFromFormat($format, $value);
            $errors = \DateTimeImmutable::getLastErrors();
            if ($date !== false && ($errors === false || ($errors['warning_count'] === 0 && $errors['error_count'] === 0))) {
                $request->merge(['completed_at' => $date->format('Y-m-d')]);
                return;
            }
        }
    }

    private function uniqueSlug(int $tenantId, ?string $requested, string $title, ?int $ignoreId = null): string
    {
        $base = Str::slug(trim((string) ($requested ?: $title)));
        if ($base === '') {
            $base = 'project';
        }

        $slug = $base;
        $suffix = 2;
        while (TenantProject::withTrashed()
            ->where('tenant_id', $tenantId)
            ->where('slug', $slug)
            ->when($ignoreId !== null, fn ($query) => $query->where('id', '<>', $ignoreId))
            ->exists()) {
            $slug = $base.'-'.$suffix++;
        }

        return $slug;
    }

    /** @return array<string, mixed> */
    private function present(TenantProject $project): array
    {
        return [
            'id' => $project->id,
            'title' => $project->title,
            'slug' => $project->slug,
            'summary' => $project->summary,
            'description' => $project->description,
            'cover_image' => $project->cover_image,
            'gallery_images' => $project->gallery_images ?? [],
            'achievements' => $project->achievements ?? [],
            'technologies' => $project->technologies ?? [],
            'team_members' => $project->team_members ?? [],
            'client_name' => $project->client_name,
            'author_name' => $project->author_name ?: $project->creator?->user?->name,
            'project_url' => $project->project_url,
            'completed_at' => $project->completed_at?->toDateString(),
            'created_by_tenant_user_id' => $project->created_by_tenant_user_id,
            'created_by_name' => $project->creator?->user?->name,
            'is_published' => $project->is_published,
            'sort_order' => $project->sort_order,
            'created_at' => $project->created_at?->toIso8601String(),
        ];
    }

    /** @param array<string, mixed> $flags */
    private function ensureEnabled(array $flags): void
    {
        abort_unless((bool) ($flags['has_projects'] ?? false), 404, 'Projects are not enabled for this tenant.');
    }
}
