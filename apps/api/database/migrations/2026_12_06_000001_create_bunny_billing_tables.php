<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('bunny_tenant_billing_rates', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->unique()->constrained()->cascadeOnDelete();
            $table->decimal('price_per_1000_views', 14, 6)->default(0);
            $table->string('currency', 3)->default('EGP');
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('bunny_billing_settlements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->date('date_from');
            $table->date('date_to');
            $table->unsignedBigInteger('views')->default(0);
            $table->decimal('price_per_1000_views', 14, 6);
            $table->decimal('amount', 16, 6);
            $table->string('currency', 3);
            $table->string('library_id');
            $table->foreignId('settled_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('settled_at');
            $table->timestamps();
            $table->index(['tenant_id', 'date_from', 'date_to']);
        });

        Schema::create('bunny_billing_settlement_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('settlement_id')->constrained('bunny_billing_settlements')->cascadeOnDelete();
            $table->unsignedBigInteger('media_asset_id')->nullable();
            $table->string('bunny_video_id');
            $table->string('title')->nullable();
            $table->unsignedBigInteger('views')->default(0);
            $table->decimal('amount', 16, 6);
            $table->timestamps();
            $table->index('bunny_video_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('bunny_billing_settlement_items');
        Schema::dropIfExists('bunny_billing_settlements');
        Schema::dropIfExists('bunny_tenant_billing_rates');
    }
};
