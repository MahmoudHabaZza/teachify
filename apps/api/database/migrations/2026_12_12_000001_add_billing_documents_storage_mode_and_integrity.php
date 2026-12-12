<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('billing_document_branding', function (Blueprint $table): void {
            $table->id();
            $table->string('legal_name', 180)->nullable();
            $table->text('address')->nullable();
            $table->string('tax_id', 80)->nullable();
            $table->string('logo_path')->nullable();
            $table->foreignId('updated_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamps();
        });

        Schema::create('billing_integrity_runs', function (Blueprint $table): void {
            $table->id();
            $table->string('status', 24);
            $table->unsignedInteger('wallets_checked')->default(0);
            $table->unsignedInteger('sequences_checked')->default(0);
            $table->unsignedInteger('mismatches')->default(0);
            $table->json('details')->nullable();
            $table->timestamp('ran_at');
            $table->timestamps();
            $table->index(['status', 'ran_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('billing_integrity_runs');
        Schema::dropIfExists('billing_document_branding');
    }
};
