<?php

use App\Models\Permission;
use App\Models\Role;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        $permission = Permission::updateOrCreate(
            ['slug' => 'education_features.manage'],
            [
                'name' => Str::headline('education features manage'),
                'description' => null,
            ],
        );

        Role::whereIn('slug', ['admin', 'tenant_owner'])
            ->each(fn (Role $role) => $role->permissions()->syncWithoutDetaching([$permission->id]));
    }

    public function down(): void
    {
        Permission::where('slug', 'education_features.manage')->delete();
    }
};
