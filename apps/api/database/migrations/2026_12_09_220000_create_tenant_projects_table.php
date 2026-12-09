<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tenant_projects', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('title', 180);
            $table->string('slug', 200);
            $table->string('summary', 500)->nullable();
            $table->longText('description')->nullable();
            $table->string('cover_image', 2048)->nullable();
            $table->json('gallery_images')->nullable();
            $table->json('achievements')->nullable();
            $table->json('technologies')->nullable();
            $table->json('team_members')->nullable();
            $table->string('client_name', 180)->nullable();
            $table->string('author_name', 180)->nullable();
            $table->string('project_url', 2048)->nullable();
            $table->date('completed_at')->nullable();
            $table->foreignId('created_by_tenant_user_id')->nullable()->constrained('tenant_users')->nullOnDelete();
            $table->boolean('is_published')->default(false);
            $table->unsignedInteger('sort_order')->default(0);
            $table->timestamps();
            $table->softDeletes();
            $table->unique(['tenant_id', 'slug']);
            $table->index(['tenant_id', 'is_published', 'sort_order']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tenant_projects');
    }
};
