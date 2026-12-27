<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('bunny_prepaid_allocations')) return;
        Schema::create('bunny_prepaid_allocations', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->decimal('amount_usd', 18, 2);
            $table->decimal('bunny_balance_at_allocation', 18, 8);
            $table->decimal('bunny_last_recharge_usd', 18, 8)->nullable();
            $table->unsignedBigInteger('wallet_transaction_id')->nullable();
            $table->string('reference', 100)->nullable()->unique();
            $table->text('note')->nullable();
            $table->foreignId('actor_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamps();
            $table->index(['tenant_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('bunny_prepaid_allocations');
    }
};
