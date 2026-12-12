<?php

namespace App\Models;

use App\Traits\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ChargePreview extends Model
{
    use BelongsToTenant;

    protected $fillable = ['tenant_id', 'billing_period', 'metric', 'watermark', 'units', 'unit_price', 'markup_percent', 'amount', 'data_quality', 'units_data_quality', 'amount_data_quality', 'currency', 'status', 'hold_reason', 'source_snapshot_id', 'pricing_version_id', 'calculation_inputs', 'held_since'];

    protected function casts(): array
    {
        return ['units' => 'decimal:8', 'unit_price' => 'decimal:12', 'markup_percent' => 'decimal:6', 'amount' => 'decimal:8', 'calculation_inputs' => 'array', 'held_since' => 'immutable_datetime'];
    }

    public function sourceSnapshot(): BelongsTo { return $this->belongsTo(BunnyRawSnapshot::class, 'source_snapshot_id'); }
    public function pricingVersion(): BelongsTo { return $this->belongsTo(PricingVersion::class); }
}
