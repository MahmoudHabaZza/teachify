<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('translation_cache', function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('tenant_scope')->default(0);
            $table->char('source_hash', 64);
            $table->string('target_locale', 8);
            $table->longText('translated_text');
            $table->timestamps();

            $table->unique(
                ['tenant_scope', 'source_hash', 'target_locale'],
                'translation_cache_lookup_unique',
            );
            $table->index(['tenant_scope', 'target_locale'], 'translation_cache_scope_locale_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('translation_cache');
    }
};
