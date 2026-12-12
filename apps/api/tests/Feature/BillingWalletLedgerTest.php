<?php

namespace Tests\Feature;

use App\Models\BillingWallet;
use App\Models\BillingWalletTransaction;
use App\Models\Role;
use App\Models\Tenant;
use App\Models\TenantUser;
use App\Models\User;
use App\Services\Billing\BillingWalletService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Database\QueryException;
use Illuminate\Validation\ValidationException;
use LogicException;
use Tests\TestCase;

class BillingWalletLedgerTest extends TestCase
{
    use RefreshDatabase;

    public function test_manual_allocation_updates_balance_and_records_signed_immutable_ledger_entry(): void
    {
        $tenant = Tenant::factory()->create(['currency' => 'EGP']);
        $actor = User::factory()->create();
        $wallets = app(BillingWalletService::class);

        $credit = $wallets->allocate($tenant, $actor, '125.50', 'credit', 'Cash payment received', 'request-credit');
        $debit = $wallets->allocate($tenant, $actor, '25.25', 'debit', 'Correct an over-allocation', 'request-debit');

        $this->assertSame('125.50', $credit['wallet']->balance);
        $this->assertSame('100.25', $debit['wallet']->balance);
        $this->assertSame('125.50', $credit['transaction']->amount);
        $this->assertSame('-25.25', $debit['transaction']->amount);
        $this->assertSame('100.25', $debit['transaction']->balance_after);
        $this->assertSame(2, BillingWalletTransaction::withoutGlobalScopes()->where('tenant_id', $tenant->id)->count());

        try {
            $credit['transaction']->update(['reason' => 'Changed']);
            $this->fail('Ledger entries must reject updates.');
        } catch (LogicException) {
            $this->assertDatabaseHas('billing_wallet_transactions', ['id' => $credit['transaction']->id, 'reason' => 'Cash payment received']);
        }
    }

    public function test_database_triggers_reject_direct_ledger_updates_and_deletes(): void
    {
        $tenant = Tenant::factory()->create();
        $actor = User::factory()->create();
        $entry = app(BillingWalletService::class)
            ->allocate($tenant, $actor, '12.00', 'credit', 'Database trigger test', 'trigger-test')['transaction'];

        try {
            \Illuminate\Support\Facades\DB::table('billing_wallet_transactions')->where('id', $entry->id)->update(['reason' => 'tampered']);
            $this->fail('The database must reject direct UPDATE statements.');
        } catch (QueryException) {
            $this->assertDatabaseHas('billing_wallet_transactions', ['id' => $entry->id, 'reason' => 'Database trigger test']);
        }

        try {
            \Illuminate\Support\Facades\DB::table('billing_wallet_transactions')->where('id', $entry->id)->delete();
            $this->fail('The database must reject direct DELETE statements.');
        } catch (QueryException) {
            $this->assertDatabaseHas('billing_wallet_transactions', ['id' => $entry->id, 'reason' => 'Database trigger test']);
        }
    }

    public function test_repeated_idempotency_key_does_not_duplicate_a_manual_allocation(): void
    {
        $tenant = Tenant::factory()->create();
        $actor = User::factory()->create();
        $wallets = app(BillingWalletService::class);

        $first = $wallets->allocate($tenant, $actor, '50.00', 'credit', 'Verified cash received', 'same-request');
        $retry = $wallets->allocate($tenant, $actor, '50.00', 'credit', 'Verified cash received', 'same-request');

        $this->assertFalse($first['already_applied']);
        $this->assertTrue($retry['already_applied']);
        $this->assertSame($first['transaction']->id, $retry['transaction']->id);
        $this->assertSame('50.00', $retry['wallet']->balance);
        $this->assertDatabaseCount('billing_wallet_transactions', 1);
    }

    public function test_idempotency_key_cannot_be_reused_for_a_different_allocation(): void
    {
        $tenant = Tenant::factory()->create();
        $actor = User::factory()->create();
        $wallets = app(BillingWalletService::class);
        $wallets->allocate($tenant, $actor, '50.00', 'credit', 'Verified cash received', 'same-request');

        try {
            $wallets->allocate($tenant, $actor, '500.00', 'credit', 'Different amount', 'same-request');
            $this->fail('A reused idempotency key with a different payload must be rejected.');
        } catch (ValidationException $exception) {
            $this->assertArrayHasKey('idempotency_key', $exception->errors());
        }

        $this->assertSame('50.00', BillingWallet::withoutGlobalScopes()->where('tenant_id', $tenant->id)->firstOrFail()->balance);
        $this->assertDatabaseCount('billing_wallet_transactions', 1);
    }

    public function test_wallets_and_ledger_entries_are_isolated_by_tenant(): void
    {
        $tenantOne = Tenant::factory()->create();
        $tenantTwo = Tenant::factory()->create();
        $actor = User::factory()->create();
        $wallets = app(BillingWalletService::class);

        $wallets->allocate($tenantOne, $actor, '75.00', 'credit', 'Tenant one allocation', 'tenant-one');
        $wallets->allocate($tenantTwo, $actor, '10.00', 'credit', 'Tenant two allocation', 'tenant-two');

        $this->assertSame('75.00', BillingWallet::withoutGlobalScopes()->where('tenant_id', $tenantOne->id)->firstOrFail()->balance);
        $this->assertSame('10.00', BillingWallet::withoutGlobalScopes()->where('tenant_id', $tenantTwo->id)->firstOrFail()->balance);
        $this->assertSame(1, BillingWalletTransaction::withoutGlobalScopes()->where('tenant_id', $tenantOne->id)->count());
        $this->assertSame(1, BillingWalletTransaction::withoutGlobalScopes()->where('tenant_id', $tenantTwo->id)->count());
    }

    public function test_manual_debit_cannot_make_balance_negative(): void
    {
        $tenant = Tenant::factory()->create();
        $actor = User::factory()->create();
        $this->expectException(ValidationException::class);

        app(BillingWalletService::class)->allocate($tenant, $actor, '1.00', 'debit', 'Invalid debit', 'invalid-debit');
    }

    public function test_tenant_wallet_endpoint_only_returns_the_current_tenants_ledger(): void
    {
        $firstTenant = Tenant::factory()->create();
        $secondTenant = Tenant::factory()->create();
        $user = User::factory()->create();
        foreach ([$firstTenant, $secondTenant] as $tenant) {
            $membership = TenantUser::factory()->create(['tenant_id' => $tenant->id, 'user_id' => $user->id]);
            $role = Role::factory()->create(['tenant_id' => $tenant->id, 'slug' => 'tenant_admin']);
            $membership->roles()->attach($role->id, ['tenant_id' => $tenant->id]);
        }

        app(BillingWalletService::class)->allocate($firstTenant, $user, '42.00', 'credit', 'First tenant top-up', 'first-tenant-top-up');
        app(BillingWalletService::class)->allocate($secondTenant, $user, '7.00', 'credit', 'Second tenant top-up', 'second-tenant-top-up');

        $this->actingAs($user)->withHeaders(['X-Tenant-ID' => (string) $firstTenant->id])
            ->getJson('/api/v1/teacher/billing/wallet')
            ->assertOk()
            ->assertJsonPath('wallet.balance', '42.00')
            ->assertJsonCount(1, 'transactions')
            ->assertJsonPath('transactions.0.reason', 'First tenant top-up');

        $this->withHeaders(['X-Tenant-ID' => (string) $secondTenant->id])
            ->getJson('/api/v1/teacher/billing/wallet')
            ->assertOk()
            ->assertJsonPath('wallet.balance', '7.00')
            ->assertJsonCount(1, 'transactions')
            ->assertJsonPath('transactions.0.reason', 'Second tenant top-up');
    }
}
