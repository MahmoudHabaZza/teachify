<?php

namespace App\Models;

use App\Traits\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class BunnyFeatureViolation extends Model
{
    use BelongsToTenant;

    protected $fillable = ['tenant_id', 'feature', 'observed_value', 'source_snapshot_id', 'detected_at', 'resolved_at'];

    protected function casts(): array { return ['detected_at' => 'immutable_datetime', 'resolved_at' => 'immutable_datetime']; }

    public function sourceSnapshot(): BelongsTo { return $this->belongsTo(BunnyRawSnapshot::class, 'source_snapshot_id'); }
}
