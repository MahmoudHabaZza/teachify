<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('content_translations', function (Blueprint $table) {
            $table->id();
            $table->string('source_hash', 64);
            $table->string('source_locale', 8);
            $table->string('target_locale', 8);
            $table->mediumText('source_text');
            $table->longText('translated_text');
            $table->string('provider', 32)->nullable();
            $table->timestamps();

            // One cached machine translation per source string and target
            // locale. The hash makes long strings cheap to look up.
            $table->unique(['source_hash', 'target_locale']);
            $table->index('target_locale');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('content_translations');
    }
};
