<?php

namespace App\Models;

use App\Casts\Encrypted;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use LogicException;

class BunnyRawSnapshot extends Model
{
    protected $fillable = [
        'tenant_id', 'scope', 'endpoint', 'request_params', 'range_from', 'range_to',
        'payload', 'raw_body', 'payload_hash', 'fetched_at', 'http_status',
    ];

    protected function casts(): array
    {
        return [
            'request_params' => 'array',
            'payload' => 'array',
            'raw_body' => Encrypted::class,
            'range_from' => 'immutable_datetime',
            'range_to' => 'immutable_datetime',
            'fetched_at' => 'immutable_datetime',
        ];
    }

    protected static function booted(): void
    {
        static::updating(static fn () => throw new LogicException('Raw Bunny snapshots are immutable.'));
        static::deleting(static fn () => throw new LogicException('Raw Bunny snapshots are immutable.'));
    }

    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Tenant::class);
    }
}
