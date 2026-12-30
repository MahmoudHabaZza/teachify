<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('bunny_prepaid_allocations') || Schema::hasColumn('bunny_prepaid_allocations', 'consumed_usd')) {
            return;
        }

        Schema::table('bunny_prepaid_allocations', function (Blueprint $table): void {
            $table->decimal('consumed_usd', 18, 2)->default('0.00')->after('amount_usd');
        });
    }

    public function down(): void
    {
        if (Schema::hasTable('bunny_prepaid_allocations') && Schema::hasColumn('bunny_prepaid_allocations', 'consumed_usd')) {
            Schema::table('bunny_prepaid_allocations', function (Blueprint $table): void {
                $table->dropColumn('consumed_usd');
            });
        }
    }
};
