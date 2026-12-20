<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('platform_bunny_settings', function (Blueprint $table) {
            $table->string('account_id', 64)->nullable()->change();
        });
    }

    public function down(): void
    {
        // Account identifiers can contain letters, so keep the string column
        // on rollback instead of risking data loss by converting it to an integer.
    }
};
