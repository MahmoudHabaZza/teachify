<?php

namespace App\Models;

use App\Events\Payments\PaymentLogUpdated;
use App\Traits\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class WalletPayment extends Model
{
    use BelongsToTenant;

    public const STATUS_PENDING = 'pending';
    public const STATUS_PAID = 'paid';
    public const STATUS_FAILED = 'failed';
    public const STATUS_EXPIRED = 'expired';

    public const TYPE_COURSE_PURCHASE = 'course_purchase';

    public const TYPE_WALLET_TOPUP = 'wallet_topup';

    protected $fillable = [
        'tenant_id',
        'wallet_id',
        'course_id',
        'tenant_user_id',
        'payment_type',
        'reference',
        'amount',
        'currency',
        'status',
        'provider',
        'provider_invoice_id',
        'provider_invoice_key',
        'provider_payment_url',
        'provider_reference',
        'failure_reason',
        'metadata',
        'paid_at',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'metadata' => 'array',
            'paid_at' => 'datetime',
        ];
    }

    /**
     * Broadcast a compact signal whenever a payment appears or changes state.
     * The tenant dashboard uses it to refresh the payment log instantly;
     * broadcasting is a no-op when no Reverb/Pusher driver is configured.
     */
    protected static function booted(): void
    {
        static::created(function (self $payment): void {
            $payment->broadcastLogUpdate();
        });

        static::updated(function (self $payment): void {
            if ($payment->wasChanged(['status', 'amount', 'paid_at', 'provider_reference'])) {
                $payment->broadcastLogUpdate();
            }
        });
    }

    private function broadcastLogUpdate(): void
    {
        if ($this->tenant_id === null) {
            return;
        }

        PaymentLogUpdated::dispatch(
            (int) $this->tenant_id,
            (int) $this->id,
            $this->reference,
            $this->status,
            $this->payment_type,
            (float) $this->amount,
            $this->currency,
            $this->paid_at?->toIso8601String(),
        );
    }

    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Tenant::class);
    }

    public function course(): BelongsTo
    {
        return $this->belongsTo(Course::class);
    }

    public function wallet(): BelongsTo
    {
        return $this->belongsTo(Wallet::class);
    }

    public function tenantUser(): BelongsTo
    {
        return $this->belongsTo(TenantUser::class, 'tenant_user_id');
    }

    public function course(): BelongsTo
    {
        return $this->belongsTo(Course::class);
    }

    public function transactions(): HasMany
    {
        return $this->hasMany(WalletTransaction::class);
    }

    public function isPaid(): bool
    {
        return $this->status === self::STATUS_PAID;
    }
}
