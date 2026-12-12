<?php

namespace Tests\Feature;

use App\Models\Permission;
use App\Models\Role;
use App\Models\Tenant;
use App\Models\TenantUser;
use App\Models\User;
use App\Support\DefaultRolePermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class StaffAccessTest extends TestCase
{
    use RefreshDatabase;

    public function test_direct_staff_permissions_are_returned_by_me_and_internal_roles_are_hidden(): void
    {
        [$tenant, $owner] = $this->tenantWithOwner();
        Sanctum::actingAs($owner);
        $headers = ['X-Tenant-ID' => (string) $tenant->id];

        $response = $this->postJson('/api/v1/staff/members', [
            'name' => 'Course Editor',
            'email' => 'editor@example.test',
            'password' => 'secure-password',
            'direct_permission_slugs' => ['courses.create'],
            'must_change_password' => true,
        ], $headers)->assertCreated();

        $membershipId = $response->json('member.id');
        $membership = TenantUser::query()->findOrFail($membershipId);
        $this->assertTrue($membership->must_change_password);
        $this->assertDatabaseHas('roles', [
            'tenant_id' => $tenant->id,
            'slug' => 'member-custom-'.$membership->id,
        ]);

        Sanctum::actingAs($membership->user);
        $this->getJson('/api/v1/auth/me', $headers)
            ->assertOk()
            ->assertJsonFragment(['slug' => 'courses.create'])
            ->assertJsonPath('membership.must_change_password', true);

        $this->getJson('/api/v1/tenant/auth/me', $headers)
            ->assertOk()
            ->assertJsonPath('membership.must_change_password', true);

        $this->postJson('/api/v1/tenant/auth/change-password', [
            'current_password' => 'secure-password',
            'password' => 'another-secure-password',
            'password_confirmation' => 'another-secure-password',
        ], $headers)->assertOk();
        $this->assertFalse($membership->fresh()->must_change_password);

        Sanctum::actingAs($owner);
        $this->getJson('/api/v1/roles', $headers)
            ->assertOk()
            ->assertJsonMissing(['slug' => 'member-custom-'.$membership->id]);
    }

    public function test_staff_members_cannot_be_assigned_tenant_owner_role(): void
    {
        [$tenant, $owner, $ownerRole] = $this->tenantWithOwner();
        Sanctum::actingAs($owner);

        $this->postJson('/api/v1/staff/members', [
            'name' => 'Escalation Attempt',
            'email' => 'escalation@example.test',
            'password' => 'secure-password',
            'role_ids' => [$ownerRole->id],
        ], ['X-Tenant-ID' => (string) $tenant->id])
            ->assertUnprocessable();
    }

    public function test_employee_without_permissions_can_reach_only_the_forced_password_change_gate(): void
    {
        [$tenant, $owner] = $this->tenantWithOwner();
        Sanctum::actingAs($owner);
        $headers = ['X-Tenant-ID' => (string) $tenant->id];

        $response = $this->postJson('/api/v1/staff/members', [
            'name' => 'New Team Member',
            'email' => 'new-member@example.test',
            'password' => 'secure-password',
            'must_change_password' => true,
        ], $headers)->assertCreated();
        $membership = TenantUser::query()->findOrFail($response->json('member.id'));

        Sanctum::actingAs($membership->user);
        $this->getJson('/api/v1/tenant/auth/me', $headers)
            ->assertOk()
            ->assertJsonPath('abilities.can_access_dashboard', true)
            ->assertJsonPath('membership.must_change_password', true)
            ->assertJsonPath('permissions', []);

        $this->postJson('/api/v1/tenant/auth/change-password', [
            'current_password' => 'secure-password',
            'password' => 'another-secure-password',
            'password_confirmation' => 'another-secure-password',
        ], $headers)->assertOk();

        $this->getJson('/api/v1/tenant/auth/me', $headers)
            ->assertOk()
            ->assertJsonPath('abilities.can_access_dashboard', false)
            ->assertJsonPath('membership.must_change_password', false);
    }

    /** @return array{Tenant, User, Role} */
    private function tenantWithOwner(): array
    {
        $tenant = Tenant::factory()->create();
        DefaultRolePermissions::ensurePermissionRecords($tenant);

        $owner = User::factory()->create();
        $membership = TenantUser::factory()->create([
            'tenant_id' => $tenant->id,
            'user_id' => $owner->id,
        ]);
        $ownerRole = Role::query()->firstOrCreate(
            ['tenant_id' => $tenant->id, 'slug' => 'tenant_owner'],
            ['name' => 'Tenant Owner'],
        );

        $permissions = collect([
            'users.view',
            'users.manage',
            'roles.view',
            'roles.assign',
            'permissions.manage',
        ])->map(fn (string $slug) => Permission::query()->firstOrCreate(
            ['slug' => $slug],
            ['name' => $slug],
        ));
        $ownerRole->permissions()->sync($permissions->pluck('id')->all());
        $membership->roles()->syncWithoutDetaching([$ownerRole->id => ['tenant_id' => $tenant->id]]);

        return [$tenant, $owner, $ownerRole];
    }
}
