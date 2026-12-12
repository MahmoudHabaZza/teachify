<?php

namespace App\Models;

use App\Casts\Encrypted;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TenantBunnySetting extends Model
{
    protected $fillable = [
        'tenant_id', 'library_id', 'library_api_key', 'stream_api_host',
        'approved_premium_encoding', 'approved_transcribing', 'approved_enterprise_drm',
        'enabled', 'last_synced_at', 'last_sync_status', 'last_sync_error',
    ];

    protected function casts(): array
    {
        return [
            'library_api_key' => Encrypted::class,
            'approved_premium_encoding' => 'boolean',
            'approved_transcribing' => 'boolean',
            'approved_enterprise_drm' => 'boolean',
            'enabled' => 'boolean',
            'last_synced_at' => 'datetime',
        ];
    }

    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Tenant::class);
    }
}
