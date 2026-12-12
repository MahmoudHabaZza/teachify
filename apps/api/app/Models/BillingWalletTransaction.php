<?php

namespace App\Models;

use App\Traits\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use LogicException;

class BillingWalletTransaction extends Model
{
    use BelongsToTenant;

    protected $fillable = [
        'tenant_id', 'billing_wallet_id', 'type', 'amount', 'balance_after',
        'currency', 'reference', 'reason', 'created_by', 'source_snapshot_id',
        'idempotency_key', 'meta',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'balance_after' => 'decimal:2',
            'meta' => 'array',
        ];
    }

    protected static function booted(): void
    {
        static::updating(static fn () => throw new LogicException('Billing wallet ledger entries are immutable.'));
        static::deleting(static fn () => throw new LogicException('Billing wallet ledger entries are immutable.'));
    }

    public function wallet(): BelongsTo
    {
        return $this->belongsTo(BillingWallet::class, 'billing_wallet_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
