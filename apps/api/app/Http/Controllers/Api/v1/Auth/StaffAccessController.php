<?php

namespace App\Http\Controllers\Api\v1\Auth;

use App\Http\Controllers\Controller;
use App\Models\Permission;
use App\Models\Role;
use App\Models\TenantUser;
use App\Models\User;
use App\Repositories\RolePermissionRepository;
use App\Services\Authorization\PermissionService;
use App\Services\Authorization\TenantAuthorizationService;
use App\Services\Tenant\TenantUserService;
use App\Support\DefaultRolePermissions;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class StaffAccessController extends Controller
{
    private const SYSTEM_ROLE_SLUGS = ['tenant_owner', 'admin', 'student', 'instructor'];

    public function __construct(private readonly TenantUserService $users) {}

    public function catalog(): JsonResponse
    {
        $this->authorizePermission('permissions.manage');
        $tenant = currentTenant();
        DefaultRolePermissions::ensurePermissionRecords($tenant);

        $permissions = Permission::query()
            ->whereIn('slug', DefaultRolePermissions::allPermissionSlugs())
            ->orderBy('slug')
            ->get(['id', 'slug', 'name', 'description']);

        return response()->json([
            'modules' => $permissions
                ->groupBy(fn (Permission $permission) => Str::before($permission->slug, '.'))
                ->map(fn ($items) => $items->values())
                ->all(),
        ]);
    }

    public function members(Request $request): JsonResponse
    {
        $this->authorizePermission('users.view');
        $baseQuery = $this->staffMembersQuery();
        $stats = [
            'total' => (clone $baseQuery)->count(),
            'active' => (clone $baseQuery)->where('status', 'active')->count(),
            'suspended' => (clone $baseQuery)->where('status', 'suspended')->count(),
        ];

        if ($search = trim((string) $request->query('search', ''))) {
            $baseQuery->whereHas('user', fn (Builder $query) => $query
                ->where('name', 'like', "%{$search}%")
                ->orWhere('email', 'like', "%{$search}%"));
        }

        if ($status = $request->query('status')) {
            $baseQuery->where('status', $status);
        }

        $members = $baseQuery
            ->orderByDesc('created_at')
            ->paginate(min(max((int) $request->query('per_page', 50), 1), 100));

        return response()->json([
            'members' => collect($members->items())->map(fn (TenantUser $member) => $this->formatMember($member))->values(),
            'meta' => [
                'current_page' => $members->currentPage(),
                'last_page' => $members->lastPage(),
                'total' => $members->total(),
            ],
            'stats' => $stats,
        ]);
    }

    public function storeMember(Request $request): JsonResponse
    {
        $this->authorizePermission('users.manage');
        $tenant = currentTenant();
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255'],
            'password' => ['required', 'string', 'min:8'],
            'phone' => ['nullable', 'string', 'max:50'],
            'department' => ['nullable', 'string', 'max:100'],
            'job_title' => ['nullable', 'string', 'max:255'],
            'role_ids' => ['sometimes', 'array'],
            'role_ids.*' => ['integer', 'distinct', Rule::exists('roles', 'id')->where('tenant_id', $tenant->id)],
            'direct_permission_slugs' => ['sometimes', 'array'],
            'direct_permission_slugs.*' => ['string', Rule::in(DefaultRolePermissions::allPermissionSlugs())],
            'must_change_password' => ['sometimes', 'boolean'],
        ]);

        $roleIds = $validated['role_ids'] ?? [];
        $directSlugs = $validated['direct_permission_slugs'] ?? [];
        if ($roleIds !== []) {
            $this->authorizePermission('roles.assign');
            $this->assertAssignableRoles($roleIds);
        }
        if ($request->exists('direct_permission_slugs')) {
            $this->authorizePermission('permissions.manage');
        }

        $email = mb_strtolower(trim($validated['email']));
        if (User::query()->where('email', $email)->exists()) {
            throw ValidationException::withMessages([
                'email' => ['البريد الإلكتروني مستخدم بالفعل. استخدم بريداً غير مرتبط بحساب آخر.'],
            ]);
        }

        DefaultRolePermissions::ensurePermissionRecords($tenant);
        $member = DB::transaction(function () use ($validated, $email, $roleIds, $directSlugs, $tenant): TenantUser {
            $membership = $this->users->create([
                ...$validated,
                'email' => $email,
                'role_ids' => $roleIds,
            ]);

            $directRole = $this->directRoleFor($membership, true);
            $directRole->permissions()->sync($this->permissionIds($directSlugs));
            $membership->roles()->syncWithoutDetaching([
                $directRole->id => ['tenant_id' => $tenant->id],
            ]);
            $membership->forceFill([
                'must_change_password' => $validated['must_change_password'] ?? true,
            ])->save();

            return $membership->refresh()->load(['user', 'roles.permissions']);
        });

        $this->clearPermissionCaches($tenant->id);

        return response()->json([
            'message' => 'تم إنشاء الموظف بنجاح.',
            'member' => $this->formatMember($member),
        ], 201);
    }

    public function updateMember(Request $request, int $id): JsonResponse
    {
        $this->authorizePermission('users.manage');
        $tenant = currentTenant();
        $member = $this->findStaffMember($id);
        $this->protectMember($member);

        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'max:255'],
            'email' => ['sometimes', 'email', 'max:255', Rule::unique('users', 'email')->ignore($member->user_id)],
            'phone' => ['sometimes', 'nullable', 'string', 'max:50'],
            'department' => ['sometimes', 'nullable', 'string', 'max:100'],
            'job_title' => ['sometimes', 'nullable', 'string', 'max:255'],
            'role_ids' => ['sometimes', 'array'],
            'role_ids.*' => ['integer', 'distinct', Rule::exists('roles', 'id')->where('tenant_id', $tenant->id)],
            'direct_permission_slugs' => ['sometimes', 'array'],
            'direct_permission_slugs.*' => ['string', Rule::in(DefaultRolePermissions::allPermissionSlugs())],
            'must_change_password' => ['sometimes', 'boolean'],
            'status' => ['sometimes', Rule::in(['active', 'inactive', 'suspended', 'pending'])],
        ]);

        if (array_key_exists('role_ids', $validated)) {
            $this->authorizePermission('roles.assign');
            $this->assertAssignableRoles($validated['role_ids']);
        }
        if (array_key_exists('direct_permission_slugs', $validated)) {
            $this->authorizePermission('permissions.manage');
        }

        DefaultRolePermissions::ensurePermissionRecords($tenant);
        $member = DB::transaction(function () use ($member, $validated, $tenant): TenantUser {
            $updateData = collect($validated)->except([
                'role_ids', 'direct_permission_slugs', 'must_change_password',
            ])->all();
            if (isset($updateData['email'])) {
                $updateData['email'] = mb_strtolower(trim($updateData['email']));
            }
            if ($updateData !== []) {
                $member = $this->users->update($member->id, $updateData);
            }

            $directRole = $this->directRoleFor($member, true);
            if (array_key_exists('role_ids', $validated)) {
                $roleIds = [...$validated['role_ids'], $directRole->id];
                $member->roles()->sync(collect($roleIds)->mapWithKeys(
                    fn (int $roleId) => [$roleId => ['tenant_id' => $tenant->id]],
                )->all());
            }
            if (array_key_exists('direct_permission_slugs', $validated)) {
                $directRole->permissions()->sync($this->permissionIds($validated['direct_permission_slugs']));
            }
            if (array_key_exists('must_change_password', $validated)) {
                $member->forceFill(['must_change_password' => $validated['must_change_password']])->save();
            }

            return $member->refresh()->load(['user', 'roles.permissions']);
        });

        $this->clearPermissionCaches($tenant->id);

        return response()->json([
            'message' => 'تم تحديث بيانات الموظف.',
            'member' => $this->formatMember($member),
        ]);
    }

    public function destroyMember(int $id): JsonResponse
    {
        $this->authorizePermission('users.manage');
        $tenant = currentTenant();
        $member = $this->findStaffMember($id);
        $this->protectMember($member);

        DB::transaction(function () use ($member): void {
            $directRole = $this->directRoleFor($member, false);
            $this->users->delete($member->id);
            $directRole?->delete();
        });
        $this->clearPermissionCaches($tenant->id);

        return response()->json(['message' => 'تم حذف الموظف.']);
    }

    public function updateMemberStatus(Request $request, int $id): JsonResponse
    {
        $this->authorizePermission('users.manage');
        $member = $this->findStaffMember($id);
        $this->protectMember($member);
        $validated = $request->validate([
            'status' => ['required', Rule::in(['active', 'suspended'])],
        ]);

        $member = $validated['status'] === 'active'
            ? $this->users->activate($member->id)
            : $this->users->suspend($member->id);
        $this->clearPermissionCaches(currentTenant()->id);

        return response()->json([
            'message' => 'تم تحديث حالة الموظف.',
            'member' => $this->formatMember($member->load(['user', 'roles.permissions'])),
        ]);
    }

    public function roles(): JsonResponse
    {
        $this->authorizePermission('roles.view');
        $roles = Role::query()
            ->where('tenant_id', currentTenant()->id)
            ->whereNotIn('slug', self::SYSTEM_ROLE_SLUGS)
            ->where('slug', 'not like', 'member-custom-%')
            ->with(['permissions' => fn ($query) => $query->whereIn('permissions.slug', DefaultRolePermissions::allPermissionSlugs())])
            ->withCount('memberships')
            ->orderBy('name')
            ->get();

        return response()->json([
            'roles' => $roles->map(fn (Role $role) => $this->formatRole($role))->values(),
        ]);
    }

    public function storeRole(Request $request): JsonResponse
    {
        $this->authorizeRoleManagement();
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'permission_slugs' => ['sometimes', 'array'],
            'permission_slugs.*' => ['string', Rule::in(DefaultRolePermissions::allPermissionSlugs())],
        ]);
        $tenant = currentTenant();
        DefaultRolePermissions::ensurePermissionRecords($tenant);
        $slug = $this->uniqueRoleSlug($validated['name'], $tenant->id);

        $role = DB::transaction(function () use ($tenant, $validated, $slug): Role {
            $role = Role::query()->create([
                'tenant_id' => $tenant->id,
                'name' => $validated['name'],
                'slug' => $slug,
            ]);
            $role->permissions()->sync($this->permissionIds($validated['permission_slugs'] ?? []));

            return $role->load('permissions');
        });
        $this->clearPermissionCaches($tenant->id);

        return response()->json([
            'message' => 'تم إنشاء الدور.',
            'role' => $this->formatRole($role),
        ], 201);
    }

    public function updateRole(Request $request, int $id): JsonResponse
    {
        $this->authorizeRoleManagement();
        $role = $this->findCustomRole($id);
        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'max:255'],
            'permission_slugs' => ['sometimes', 'array'],
            'permission_slugs.*' => ['string', Rule::in(DefaultRolePermissions::allPermissionSlugs())],
        ]);
        $tenantId = currentTenant()->id;
        DefaultRolePermissions::ensurePermissionRecords(currentTenant());

        if (array_key_exists('name', $validated)) {
            $role->name = $validated['name'];
            $role->save();
        }
        if (array_key_exists('permission_slugs', $validated)) {
            $role->permissions()->sync($this->permissionIds($validated['permission_slugs']));
        }
        $this->clearPermissionCaches($tenantId);

        return response()->json([
            'message' => 'تم تحديث الدور.',
            'role' => $this->formatRole($role->refresh()->load('permissions')),
        ]);
    }

    public function destroyRole(int $id): JsonResponse
    {
        $this->authorizeRoleManagement();
        $role = $this->findCustomRole($id);
        if ($role->memberships()->exists()) {
            throw ValidationException::withMessages([
                'role' => ['لا يمكن حذف دور مرتبط بموظفين. أزل إسناده أولاً.'],
            ]);
        }

        $tenantId = currentTenant()->id;
        $role->delete();
        $this->clearPermissionCaches($tenantId);

        return response()->json(['message' => 'تم حذف الدور.']);
    }

    private function staffMembersQuery(): Builder
    {
        $tenantId = currentTenant()->id;

        return TenantUser::query()
            ->where('tenant_id', $tenantId)
            ->where('is_instructor', false)
            ->whereHas('roles', fn (Builder $query) => $query
                ->where('roles.tenant_id', $tenantId)
                ->where('roles.slug', 'like', 'member-custom-%'))
            ->with(['user', 'roles.permissions']);
    }

    private function formatMember(TenantUser $member): array
    {
        $directRole = $member->roles->first(fn (Role $role) => $role->slug === $this->directRoleSlug($member));
        $roles = $member->roles->reject(fn (Role $role) => str_starts_with($role->slug, 'member-custom-'));
        $directSlugs = $directRole?->permissions->pluck('slug')->values() ?? collect();
        $rolePermissions = $roles->flatMap(fn (Role $role) => $role->permissions)->unique('id');

        return [
            'id' => (string) $member->id,
            'fullName' => $member->user?->name ?? '',
            'email' => $member->user?->email ?? '',
            'phone' => $member->phone ?? $member->user?->phone,
            'department' => $member->department,
            'jobTitle' => $member->job_title,
            'status' => $member->status,
            'must_change_password' => (bool) $member->must_change_password,
            'roles' => $roles->map(fn (Role $role) => [
                'id' => (string) $role->id,
                'name' => $role->name,
                'slug' => $role->slug,
                'permissions' => $role->permissions->map(fn (Permission $permission) => [
                    'id' => (string) $permission->id,
                    'slug' => $permission->slug,
                    'name' => $permission->name,
                ])->values(),
            ])->values(),
            'direct_permission_slugs' => $directSlugs,
            'permissions' => $rolePermissions->pluck('slug')->merge($directSlugs)->unique()->values(),
            'created_at' => $member->created_at?->toIso8601String(),
        ];
    }

    private function formatRole(Role $role): array
    {
        return [
            'id' => (string) $role->id,
            'name' => $role->name,
            'slug' => $role->slug,
            'permissions' => $role->permissions->map(fn (Permission $permission) => [
                'id' => (string) $permission->id,
                'slug' => $permission->slug,
                'name' => $permission->name,
            ])->values(),
            'members_count' => (int) ($role->memberships_count ?? 0),
        ];
    }

    private function findStaffMember(int $id): TenantUser
    {
        $tenantId = currentTenant()->id;

        return TenantUser::query()
            ->where('tenant_id', $tenantId)
            ->whereHas('roles', fn (Builder $query) => $query
                ->where('roles.tenant_id', $tenantId)
                ->where('roles.slug', $this->directRoleSlugForId($id)))
            ->with(['user', 'roles.permissions'])
            ->findOrFail($id);
    }

    private function protectMember(TenantUser $member): void
    {
        if (currentTenantUser()?->id === $member->id) {
            abort(403, 'لا يمكنك تعديل صلاحيات حسابك من هذه الصفحة.');
        }
        if ($member->roles()->where('roles.slug', 'tenant_owner')->exists()) {
            abort(403, 'لا يمكن إدارة حساب مالك المنصة من هنا.');
        }
    }

    private function directRoleFor(TenantUser $member, bool $create): ?Role
    {
        $slug = $this->directRoleSlug($member);
        $attributes = [
            'tenant_id' => currentTenant()->id,
            'slug' => $slug,
        ];
        $query = Role::query()->where($attributes);

        return $create
            ? $query->firstOrCreate($attributes, ['name' => 'صلاحيات مباشرة: '.($member->user?->name ?? $member->id)])
            : $query->first();
    }

    private function directRoleSlug(TenantUser $member): string
    {
        return 'member-custom-'.$member->id;
    }

    private function directRoleSlugForId(int $id): string
    {
        return 'member-custom-'.$id;
    }

    private function permissionIds(array $slugs): array
    {
        return Permission::query()->whereIn('slug', $slugs)->pluck('id')->all();
    }

    private function assertAssignableRoles(array $roleIds): void
    {
        $roles = Role::query()
            ->where('tenant_id', currentTenant()->id)
            ->whereIn('id', $roleIds)
            ->get(['id', 'slug']);

        if ($roles->count() !== count(array_unique($roleIds)) || $roles->contains(
            fn (Role $role) => in_array($role->slug, self::SYSTEM_ROLE_SLUGS, true)
                || str_starts_with($role->slug, 'member-custom-'),
        )) {
            throw ValidationException::withMessages([
                'role_ids' => ['لا يمكن إسناد الأدوار النظامية أو الداخلية إلى الموظفين.'],
            ]);
        }
    }

    private function findCustomRole(int $id): Role
    {
        return Role::query()
            ->where('tenant_id', currentTenant()->id)
            ->whereNotIn('slug', self::SYSTEM_ROLE_SLUGS)
            ->where('slug', 'not like', 'member-custom-%')
            ->with('permissions')
            ->findOrFail($id);
    }

    private function uniqueRoleSlug(string $name, int $tenantId): string
    {
        $base = Str::slug($name) ?: 'staff-role';
        $slug = $base;
        $counter = 2;

        while (Role::query()->where('tenant_id', $tenantId)->where('slug', $slug)->exists()) {
            $slug = $base.'-'.$counter++;
        }

        return $slug;
    }

    private function authorizeRoleManagement(): void
    {
        $this->authorizePermission('roles.assign');
        $this->authorizePermission('permissions.manage');
    }

    private function authorizePermission(string $permission): void
    {
        app(TenantAuthorizationService::class)->authorize(request()->user(), currentTenant(), $permission);
    }

    private function clearPermissionCaches(int $tenantId): void
    {
        app(PermissionService::class)->clearAllUserCaches($tenantId);
        app(RolePermissionRepository::class)->clearMatrixCache($tenantId);
    }
}