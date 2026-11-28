<?php

namespace Tests\Feature;

use App\Models\EducationalStage;
use App\Models\Permission;
use App\Models\Role;
use App\Models\Subject;
use App\Models\Tenant;
use App\Models\TenantUser;
use App\Models\User;
use App\Services\Authorization\AuthorizationService;
use Database\Seeders\IdentityAccessSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Gate;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class EducationFeaturesTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_can_toggle_features_and_disabling_subjects_purges_tenant_data(): void
    {
        $tenant = Tenant::factory()->create();
        $admin = $this->memberWithRole($tenant, 'admin');

        $stage = EducationalStage::create([
            'tenant_id' => $tenant->id,
            'created_by_tenant_user_id' => $admin->id,
            'name' => 'المستوى الابتدائي',
            'is_active' => true,
        ]);
        $subject = Subject::create([
            'tenant_id' => $tenant->id,
            'created_by_tenant_user_id' => $admin->id,
            'name' => 'الرياضيات',
            'is_active' => true,
        ]);

        Sanctum::actingAs($admin->user);
        $headers = ['X-Tenant-ID' => (string) $tenant->id];

        $this->getJson('/api/v1/education-features', $headers)
            ->assertOk()
            ->assertJsonPath('flags.has_educational_stages', true)
            ->assertJsonPath('flags.has_educational_subjects', true);

        $this->putJson('/api/v1/education-features', [
            'has_educational_stages' => false,
            'has_educational_subjects' => false,
        ], $headers)
            ->assertOk()
            ->assertJsonPath('flags.has_educational_stages', false)
            ->assertJsonPath('flags.has_educational_subjects', false);

        // The homepage "educational levels" section keeps its rows.
        $this->assertDatabaseHas('educational_stages', ['id' => $stage->id]);
        // Subjects are fully purged for this tenant only.
        $this->assertDatabaseMissing('subjects', ['id' => $subject->id]);

        $tenant->refresh();
        $this->assertFalse((bool) $tenant->feature_flags['has_educational_stages']);
        $this->assertFalse((bool) $tenant->feature_flags['has_educational_subjects']);
    }

    private function memberWithRole(Tenant $tenant, string $roleSlug): TenantUser
    {
        if (! Role::query()->where('tenant_id', $tenant->id)->exists()) {
            $this->seed(IdentityAccessSeeder::class);
        }

        if (! Permission::query()->where('slug', 'education_features.manage')->exists()) {
            $this->fail('Education feature permission was not seeded.');
        }

        // Production registers these gates at boot from the permissions table;
        // a fresh test DB is empty at boot, so register them per-test instead.
        foreach (Permission::query()->pluck('slug') as $slug) {
            Gate::define($slug, function ($user) use ($slug) {
                return app(AuthorizationService::class)->hasPermission($user, $slug);
            });
        }

        $membership = TenantUser::factory()->create([
            'tenant_id' => $tenant->id,
            'user_id' => User::factory()->create()->id,
            'status' => 'active',
        ]);

        $role = Role::query()
            ->where('tenant_id', $tenant->id)
            ->where('slug', $roleSlug)
            ->firstOrFail();

        $membership->roles()->attach($role->id, ['tenant_id' => $tenant->id]);

        return $membership->load('user');
    }
}
