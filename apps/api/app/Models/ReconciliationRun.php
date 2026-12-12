<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ReconciliationRun extends Model
{
    protected $fillable = ['scope', 'billing_period', 'status', 'expected_bandwidth_bytes', 'account_bandwidth_bytes', 'bandwidth_variance_bytes', 'expected_storage_bytes', 'account_storage_bytes', 'storage_variance_bytes', 'expected_amount', 'account_amount', 'amount_variance', 'currency', 'tolerance', 'affected_periods', 'details', 'ran_at'];

    protected function casts(): array
    {
        return ['expected_bandwidth_bytes' => 'decimal:8', 'account_bandwidth_bytes' => 'decimal:8', 'bandwidth_variance_bytes' => 'decimal:8', 'expected_storage_bytes' => 'decimal:8', 'account_storage_bytes' => 'decimal:8', 'storage_variance_bytes' => 'decimal:8', 'expected_amount' => 'decimal:8', 'account_amount' => 'decimal:8', 'amount_variance' => 'decimal:8', 'tolerance' => 'decimal:8', 'affected_periods' => 'array', 'details' => 'array', 'ran_at' => 'immutable_datetime'];
    }
}
