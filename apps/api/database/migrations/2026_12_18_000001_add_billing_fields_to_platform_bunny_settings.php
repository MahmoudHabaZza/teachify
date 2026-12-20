<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('platform_bunny_settings', function (Blueprint $table) {
            // Billing API key (separate from storage/stream keys, needs Billing.Read scope)
            $table->text('billing_api_key')->nullable()->after('stream_api_key');
            
            // Pull Zone ID for invoice reconciliation and billing summary
            $table->unsignedBigInteger('pull_zone_id')->nullable()->after('billing_api_key');
            
            // Storage Zone ID for storage statistics
            $table->unsignedBigInteger('storage_zone_id')->nullable()->after('pull_zone_id');
            
            // Billing currency (defaults to USD)
            $table->string('billing_currency', 3)->default('USD')->after('storage_zone_id');
            
            // Bunny Account ID (optional, for reference)
            $table->unsignedBigInteger('account_id')->nullable()->after('billing_currency');
        });
    }

    public function down(): void
    {
        Schema::table('platform_bunny_settings', function (Blueprint $table) {
            $table->dropColumn([
                'billing_api_key',
                'pull_zone_id',
                'storage_zone_id',
                'billing_currency',
                'account_id',
            ]);
        });
    }
};