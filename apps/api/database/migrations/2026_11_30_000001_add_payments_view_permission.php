<?php

use App\Models\Permission;
use App\Models\Role;
use App\Support\DefaultRolePermissions;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Str;

return new class extends Migration
{
    /**
     * Grant finance members read-only access to the tenant payment log.
     * The catalog sync also backfills every existing tenant role and clears
     * cached permission sets.
     */
    public function up(): void
    {
        $permission = Permission::updateOrCreate(
            ['slug' => 'payments.view'],
            [
                'name' => Str::headline('payments view'),
                'description' => 'عرض سجل المدفوعات لعمليات شراء الكورسات وشحن المحفظة',
            ],
        );

        Role::whereIn('slug', ['admin', 'tenant_owner'])
            ->each(fn (Role $role) => $role->permissions()->syncWithoutDetaching([$permission->id]));

        DefaultRolePermissions::syncAllTenants();
    }

    public function down(): void
    {
        Permission::where('slug', 'payments.view')->delete();
    }
};
