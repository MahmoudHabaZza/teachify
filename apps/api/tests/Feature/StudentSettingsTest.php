<?php

namespace Tests\Feature;

use App\Models\Tenant;
use App\Models\TenantUser;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class StudentSettingsTest extends TestCase
{
    use RefreshDatabase;

    public function test_student_can_read_own_settings(): void
    {
        [$tenant, $user] = $this->studentMembership(timezone: 'Asia/Riyadh');

        Sanctum::actingAs($user);

        $this->getJson('/api/v1/student/settings', $this->tenantHeader($tenant))
            ->assertOk()
            ->assertJsonPath('data.locale', 'ar')
            ->assertJsonPath('data.timezone', 'Asia/Riyadh');
    }

    public function test_student_can_update_timezone(): void
    {
        [$tenant, $user, $membership] = $this->studentMembership();

        Sanctum::actingAs($user);

        $this->putJson('/api/v1/student/settings', [
            'timezone' => 'Africa/Cairo',
        ], $this->tenantHeader($tenant))
            ->assertOk()
            ->assertJsonPath('data.timezone', 'Africa/Cairo');

        $this->assertDatabaseHas('tenant_users', [
            'id' => $membership->id,
            'timezone' => 'Africa/Cairo',
        ]);
    }

    public function test_student_cannot_set_an_invalid_timezone_or_locale(): void
    {
        [$tenant, $user, $membership] = $this->studentMembership();

        Sanctum::actingAs($user);

        $this->putJson('/api/v1/student/settings', [
            'timezone' => 'Not/AZone',
        ], $this->tenantHeader($tenant))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('timezone');

        $this->putJson('/api/v1/student/settings', [
            'locale' => 'en',
        ], $this->tenantHeader($tenant))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('locale');

        $this->assertDatabaseHas('tenant_users', [
            'id' => $membership->id,
            'timezone' => 'UTC',
            'locale' => 'ar',
        ]);
    }

    public function test_settings_require_authentication(): void
    {
        [$tenant] = $this->studentMembership();

        $this->getJson('/api/v1/student/settings', $this->tenantHeader($tenant))
            ->assertUnauthorized();
    }

    /**
     * @return array{0: Tenant, 1: User, 2: TenantUser}
     */
    private function studentMembership(string $timezone = 'UTC'): array
    {
        $tenant = Tenant::factory()->create();
        $user = User::factory()->create(['email' => 'student@example.com']);
        $membership = TenantUser::factory()->create([
            'tenant_id' => $tenant->id,
            'user_id' => $user->id,
            'status' => 'active',
            'locale' => 'ar',
            'timezone' => $timezone,
        ]);

        return [$tenant, $user, $membership];
    }

    /**
     * @return array<string, string>
     */
    private function tenantHeader(Tenant $tenant): array
    {
        return ['X-Tenant-ID' => (string) $tenant->id];
    }
}
