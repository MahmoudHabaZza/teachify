<?php

namespace App\Models;

use App\Traits\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

class TenantProject extends Model
{
    use BelongsToTenant, SoftDeletes;

    protected $fillable = [
        'tenant_id',
        'title',
        'slug',
        'summary',
        'description',
        'cover_image',
        'gallery_images',
        'achievements',
        'technologies',
        'team_members',
        'client_name',
        'author_name',
        'project_url',
        'completed_at',
        'created_by_tenant_user_id',
        'is_published',
        'sort_order',
    ];

    protected function casts(): array
    {
        return [
            'gallery_images' => 'array',
            'achievements' => 'array',
            'technologies' => 'array',
            'team_members' => 'array',
            'completed_at' => 'date:Y-m-d',
            'is_published' => 'boolean',
            'sort_order' => 'integer',
        ];
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(TenantUser::class, 'created_by_tenant_user_id');
    }
}
