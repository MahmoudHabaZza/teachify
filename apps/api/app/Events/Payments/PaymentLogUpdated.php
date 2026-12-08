<?php

namespace App\Events\Payments;

use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;
use Illuminate\Queue\SerializesModels;

/**
 * Fired the moment a gateway payment is created or changes state.
 *
 * ShouldBroadcastNow is intentional: the tenant payment log must update live
 * as soon as a webhook confirms a payment, without waiting for a queue worker.
 */
class PaymentLogUpdated implements ShouldBroadcastNow
{
    use Dispatchable, InteractsWithSockets, SerializesModels;

    public function __construct(
        public int $tenantId,
        public int $paymentId,
        public string $reference,
        public string $status,
        public string $paymentType,
        public float $amount,
        public string $currency,
        public ?string $paidAt,
    ) {
    }

    public function broadcastOn(): PrivateChannel
    {
        return new PrivateChannel("payments.tenant.{$this->tenantId}");
    }

    public function broadcastAs(): string
    {
        return 'payment.updated';
    }

    /**
     * @return array<string, mixed>
     */
    public function broadcastWith(): array
    {
        return [
            'tenant_id' => $this->tenantId,
            'payment_id' => $this->paymentId,
            'reference' => $this->reference,
            'status' => $this->status,
            'payment_type' => $this->paymentType,
            'amount' => $this->amount,
            'currency' => $this->currency,
            'paid_at' => $this->paidAt,
        ];
    }
}
