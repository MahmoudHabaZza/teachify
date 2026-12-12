<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PricingVersion extends Model
{
    protected $fillable = ['tenant_id', 'metric', 'unit_price', 'markup_percent', 'currency', 'unit', 'effective_from', 'effective_to', 'created_by', 'meta'];

    protected function casts(): array
    {
        return ['unit_price' => 'decimal:12', 'markup_percent' => 'decimal:6', 'effective_from' => 'immutable_datetime', 'effective_to' => 'immutable_datetime', 'meta' => 'array'];
    }

    public function tenant(): BelongsTo { return $this->belongsTo(Tenant::class); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }
}
