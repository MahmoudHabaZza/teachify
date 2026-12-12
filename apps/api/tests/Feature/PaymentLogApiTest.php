<?php

namespace Tests\Feature;

use App\Models\Course;
use App\Models\Permission;
use App\Models\Role;
use App\Models\Tenant;
use App\Models\TenantDomain;
use App\Models\TenantUser;
use App\Models\User;
use App\Models\WalletPayment;
use Database\Seeders\IdentityAccessSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PaymentLogApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
    }

    public function test_owner_can_list_filter_and_summarize_payments(): void
    {
        $tenant = Tenant::factory()->create();
        $this->createDomain($tenant, 'payments.test');
        $owner = $this->memberWithRole($tenant, 'tenant_owner');
        $student = $this->student($tenant, 'فاطمة', 'الزهراء');

        $this->payment($tenant, $student, [
            'reference' => 'TOP-1001',
            'status' => WalletPayment::STATUS_PAID,
            'amount' => 100,
            'provider' => 'fawaterk',
            'payment_type' => WalletPayment::TYPE_WALLET_TOPUP,
        ]);
        $this->payment($tenant, $student, [
            'reference' => 'COURSE-2001',
            'status' => WalletPayment::STATUS_PAID,
            'amount' => 50,
            'provider' => 'paypal',
            'payment_type' => WalletPayment::TYPE_COURSE_PURCHASE,
        ]);
        $this->payment($tenant, $student, [
            'reference' => 'TOP-3001',
            'status' => WalletPayment::STATUS_PENDING,
            'amount' => 75,
            'provider' => 'paymob',
        ]);
        $this->payment($tenant, $student, [
            'reference' => 'TOP-4001',
            'status' => WalletPayment::STATUS_FAILED,
            'amount' => 25,
            'provider' => 'fawaterk',
        ]);

        Sanctum::actingAs($owner->user);

        $this->tenantHeaders($tenant)
            ->getJson('/api/v1/teacher/payment-logs?per_page=2')
            ->assertOk()
            ->assertJsonPath('total', 4)
            ->assertJsonPath('per_page', 2)
            ->assertJsonPath('last_page', 2)
            ->assertJsonPath('summary.paid_payments', 2)
            ->assertJsonPath('summary.pending_payments', 1)
            ->assertJsonPath('summary.failed_payments', 1)
            ->assertJsonPath('summary.paid_amount', 150)
            ->assertJsonPath('summary.pending_amount', 75)
            ->assertJsonPath('summary.course_amount', 50)
            ->assertJsonPath('summary.topup_amount', 100)
            ->assertJsonPath('summary.success_rate', 50)
            ->assertJsonCount(2, 'data');

        $this->tenantHeaders($tenant)
            ->getJson('/api/v1/teacher/payment-logs?status=paid&provider=paypal')
            ->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.reference', 'COURSE-2001')
            ->assertJsonPath('summary.paid_amount', 50);

        $this->tenantHeaders($tenant)
            ->getJson('/api/v1/teacher/payment-logs?search='.urlencode('الزهراء'))
            ->assertOk()
            ->assertJsonPath('total', 4);

        $this->tenantHeaders($tenant)
            ->getJson('/api/v1/teacher/payment-logs?search=COURSE-2001')
            ->assertOk()
            ->assertJsonPath('total', 1);
    }

    public function test_payment_log_is_tenant_scoped_and_supports_details_and_export(): void
    {
        $tenant = Tenant::factory()->create();
        $otherTenant = Tenant::factory()->create();
        $this->createDomain($tenant, 'payments.test');
        $owner = $this->memberWithRole($tenant, 'tenant_owner');
        $student = $this->student($tenant, 'محمد', 'أحمد');

        $payment = $this->payment($tenant, $student, [
            'reference' => 'VISIBLE-9001',
            'status' => WalletPayment::STATUS_PAID,
            'payment_type' => WalletPayment::TYPE_COURSE_PURCHASE,
            'provider_reference' => 'GW-9001',
        ]);
        $this->payment($otherTenant, $this->student($otherTenant, 'غريب', 'مستخدم'), [
            'reference' => 'HIDDEN-9002',
            'status' => WalletPayment::STATUS_PAID,
        ]);

        Sanctum::actingAs($owner->user);

        $this->tenantHeaders($tenant)
            ->getJson('/api/v1/teacher/payment-logs')
            ->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.reference', 'VISIBLE-9001');

        $this->tenantHeaders($tenant)
            ->getJson("/api/v1/teacher/payment-logs/{$payment->id}")
            ->assertOk()
            ->assertJsonPath('data.reference', 'VISIBLE-9001')
            ->assertJsonPath('data.customer.name', 'محمد أحمد')
            ->assertJsonPath('data.payment_type', 'course_purchase');

        $this->tenantHeaders($tenant)
            ->get("/api/v1/teacher/payment-logs/export")
            ->assertOk()
            ->assertHeader('Content-Type', 'text/csv; charset=utf-8')
            ->assertSee('VISIBLE-9001')
            ->assertDontSee('HIDDEN-9002');
    }

    public function test_member_without_payments_permission_cannot_read_the_log(): void
    {
        $tenant = Tenant::factory()->create();
        $this->createDomain($tenant, 'payments.test');
        $student = $this->memberWithRole($tenant, 'student');

        Sanctum::actingAs($student->user);

        $this->tenantHeaders($tenant)
            ->getJson('/api/v1/teacher/payment-logs')
            ->assertForbidden();
    }

    private function tenantHeaders(Tenant $tenant): \Illuminate\Testing\TestResponse
    {
        return $this->withHeaders([
            'X-Tenant-ID' => (string) $tenant->id,
            'Host' => 'payments.test',
        ]);
    }

    private function createDomain(Tenant $tenant, string $domain): void
    {
        TenantDomain::create([
            'tenant_id' => $tenant->id,
            'domain' => $domain,
            'subdomain' => null,
            'type' => 'custom',
            'status' => 'active',
            'is_primary' => true,
        ]);
    }

    private function memberWithRole(Tenant $tenant, string $roleSlug): TenantUser
    {
        if (! Role::query()->where('tenant_id', $tenant->id)->exists()) {
            $this->seed(IdentityAccessSeeder::class);
        }

        $this->assertTrue(Permission::query()->where('slug', 'payments.view')->exists());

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

    private function student(Tenant $tenant, string $firstName, string $lastName): TenantUser
    {
        return TenantUser::factory()->create([
            'tenant_id' => $tenant->id,
            'user_id' => User::factory()->create(['name' => $firstName.' '.$lastName])->id,
            'first_name' => $firstName,
            'last_name' => $lastName,
            'status' => 'active',
        ]);
    }

    /**
     * @param  array<string, mixed>  $overrides
     */
    private function payment(Tenant $tenant, TenantUser $student, array $overrides = []): WalletPayment
    {
        return WalletPayment::create(array_merge([
            'tenant_id' => $tenant->id,
            'wallet_id' => null,
            'course_id' => null,
            'tenant_user_id' => $student->id,
            'reference' => 'REF-'.strtoupper(bin2hex(random_bytes(6))),
            'amount' => 100,
            'currency' => 'EGP',
            'status' => WalletPayment::STATUS_PENDING,
            'provider' => 'fawaterk',
            'payment_type' => WalletPayment::TYPE_WALLET_TOPUP,
            'metadata' => [],
        ], $overrides));
    }
}
