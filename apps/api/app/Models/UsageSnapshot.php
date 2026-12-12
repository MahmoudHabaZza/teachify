<?php

namespace App\Models;

use App\Traits\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class UsageSnapshot extends Model
{
    use BelongsToTenant;

    protected $fillable = [
        'tenant_id', 'usage_date', 'metric', 'subject_type', 'subject_id', 'value',
        'unit', 'data_quality', 'method', 'source_snapshot_id', 'observed_at',
    ];

    protected function casts(): array
    {
        return ['usage_date' => 'date', 'value' => 'decimal:8', 'observed_at' => 'immutable_datetime'];
    }

    public function sourceSnapshot(): BelongsTo
    {
        return $this->belongsTo(BunnyRawSnapshot::class, 'source_snapshot_id');
    }
}
