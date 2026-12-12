<?php

namespace App\Services\Billing;

use Closure;
use App\Models\BillingWallet;
use App\Models\BillingWalletTransaction;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class BillingWalletService
{
    /** The only credit path for billing top-ups, vouchers, and payments. */
    public function credit(
        Tenant $tenant,
        string $amount,
        string $currency,
        string $type,
        string $idempotencyKey,
        string $reference,
        string $reason,
        ?User $actor = null,
        array $meta = [],
    ): array {
        if (! in_array($type, ['topup', 'voucher_redeem', 'manual_allocation', 'invoice_payment'], true)) {
            throw ValidationException::withMessages(['type' => ['Unsupported wallet credit type.']]);
        }
        if (! preg_match('/^(?=.*[1-9])\d{1,16}(?:\.\d{1,2})?$/', $amount)) {
            throw ValidationException::withMessages(['amount' => ['Enter a positive amount with up to two decimal places.']]);
        }

        return $this->withTenantMutex($tenant->id, fn (): array => DB::transaction(function () use ($tenant, $amount, $currency, $type, $idempotencyKey, $reference, $reason, $actor, $meta): array {
            Tenant::withoutGlobalScopes()->whereKey($tenant->id)->lockForUpdate()->firstOrFail();
            $wallet = BillingWallet::withoutGlobalScopes()->firstOrCreate(
                ['tenant_id' => $tenant->id],
                ['balance' => '0.00', 'currency' => $tenant->currency ?: 'EGP'],
            );
            $wallet = BillingWallet::withoutGlobalScopes()->whereKey($wallet->id)->where('tenant_id', $tenant->id)->lockForUpdate()->firstOrFail();
            if ($wallet->currency !== strtoupper($currency)) {
                throw ValidationException::withMessages(['currency' => ['Top-up currency must match this tenant wallet currency.']]);
            }

            $existing = BillingWalletTransaction::withoutGlobalScopes()->where('tenant_id', $tenant->id)->where('idempotency_key', $idempotencyKey)->first();
            if ($existing) {
                if (bccomp((string) $existing->amount, $amount, 2) !== 0 || $existing->type !== $type || $existing->reference !== $reference || $existing->reason !== $reason) {
                    throw ValidationException::withMessages(['idempotency_key' => ['This idempotency key was already used for a different credit.']]);
                }
                $receiptMethod = $meta['receipt_method'] ?? ($meta['gateway'] ?? null) ?: match ($type) { 'voucher_redeem' => 'voucher', 'invoice_payment' => 'manual', 'manual_allocation' => 'manual_allocation', default => 'manual' };
                app(BillingCreditReceiptService::class)->issue($existing, $receiptMethod, $actor?->id);
                return ['wallet' => $wallet, 'transaction' => $existing, 'already_applied' => true];
            }

            $balance = bcadd((string) $wallet->balance, $amount, 2);
            $wallet->forceFill(['balance' => $balance])->save();
            $transaction = BillingWalletTransaction::create([
                'tenant_id' => $tenant->id,
                'billing_wallet_id' => $wallet->id,
                'type' => $type,
                'amount' => $amount,
                'balance_after' => $balance,
                'currency' => $wallet->currency,
                'reference' => $reference,
                'reason' => $reason,
                'created_by' => $actor?->id,
                'idempotency_key' => $idempotencyKey,
                'meta' => $meta,
            ]);
            $receiptMethod = $meta['receipt_method'] ?? ($meta['gateway'] ?? null) ?: match ($type) { 'voucher_redeem' => 'voucher', 'invoice_payment' => 'manual', 'manual_allocation' => 'manual_allocation', default => 'manual' };
            app(BillingCreditReceiptService::class)->issue($transaction, $receiptMethod, $actor?->id);
            DB::table('billing_payment_audits')->insert([
                'actor_id' => $actor?->id, 'tenant_id' => $tenant->id, 'action' => 'wallet_credit_recorded',
                'subject_type' => 'wallet_transaction', 'subject_id' => (string) $transaction->id,
                'data' => json_encode(['type' => $type, 'amount' => $amount, 'currency' => $currency, 'reference' => $reference, 'idempotency_key' => $idempotencyKey], JSON_THROW_ON_ERROR), 'created_at' => now(),
            ]);

            return ['wallet' => $wallet->fresh(), 'transaction' => $transaction, 'already_applied' => false];
        }, attempts: 3));
    }

    public function wallet(Tenant $tenant): BillingWallet
    {
        return $this->withTenantMutex($tenant->id, fn (): BillingWallet => DB::transaction(function () use ($tenant): BillingWallet {
            Tenant::withoutGlobalScopes()->whereKey($tenant->id)->lockForUpdate()->firstOrFail();

            return BillingWallet::withoutGlobalScopes()->firstOrCreate(
                ['tenant_id' => $tenant->id],
                ['balance' => '0.00', 'currency' => $tenant->currency ?: 'EGP'],
            );
        }, attempts: 3));
    }

    /**
     * Apply a manual allocation atomically. Amount is entered as a positive
     * decimal; direction determines whether it is credited or deducted.
     *
     * @return array{wallet: BillingWallet, transaction: BillingWalletTransaction, already_applied: bool}
     */
    public function allocate(
        Tenant $tenant,
        User $actor,
        string $amount,
        string $direction,
        string $reason,
        string $idempotencyKey,
        ?string $reference = null,
        ?string $note = null,
    ): array {
        if ($direction === 'credit') {
            $wallet = $this->wallet($tenant);
            return $this->credit($tenant, $amount, $wallet->currency, 'manual_allocation', $idempotencyKey,
                $reference ?: 'MANUAL-'.strtoupper(substr(hash('sha256', $idempotencyKey), 0, 20)), trim($reason), $actor,
                ['direction' => 'credit', 'note' => $note === null ? null : trim($note)]);
        }
        $result = $this->withTenantMutex($tenant->id, fn (): array => DB::transaction(function () use ($tenant, $actor, $amount, $direction, $reason, $idempotencyKey, $reference, $note): array {
            Tenant::withoutGlobalScopes()->whereKey($tenant->id)->lockForUpdate()->firstOrFail();
            $wallet = BillingWallet::withoutGlobalScopes()->firstOrCreate(
                ['tenant_id' => $tenant->id],
                ['balance' => '0.00', 'currency' => $tenant->currency ?: 'EGP'],
            );
            $wallet = BillingWallet::withoutGlobalScopes()->whereKey($wallet->id)->where('tenant_id', $tenant->id)->lockForUpdate()->firstOrFail();

            $existing = BillingWalletTransaction::withoutGlobalScopes()
                ->where('tenant_id', $tenant->id)
                ->where('idempotency_key', $idempotencyKey)
                ->first();
            if ($existing) {
                $expectedAmount = $direction === 'debit' ? bcsub('0', $amount, 2) : $amount;
                $expectedReference = $reference ?: 'MANUAL-'.strtoupper(substr(hash('sha256', $idempotencyKey), 0, 20));
                if (bccomp((string) $existing->amount, $expectedAmount, 2) !== 0
                    || ($existing->meta['direction'] ?? null) !== $direction
                || $existing->reason !== trim($reason)
                    || $existing->reference !== $expectedReference) {
                    throw ValidationException::withMessages([
                        'idempotency_key' => ['This idempotency key was already used for a different allocation.'],
                    ]);
                }

                return ['wallet' => $wallet, 'transaction' => $existing, 'already_applied' => true];
            }

            $signedAmount = $direction === 'debit' ? bcsub('0', $amount, 2) : $amount;
            $newBalance = bcadd((string) $wallet->balance, $signedAmount, 2);

            if (bccomp($newBalance, '0.00', 2) < 0) {
                throw ValidationException::withMessages(['amount' => ['The allocation cannot reduce the wallet below zero.']]);
            }

            $wallet->forceFill(['balance' => $newBalance])->save();
            $transaction = BillingWalletTransaction::create([
                'tenant_id' => $tenant->id,
                'billing_wallet_id' => $wallet->id,
                'type' => 'manual_allocation',
                'amount' => $signedAmount,
                'balance_after' => $newBalance,
                'currency' => $wallet->currency,
                'reference' => $reference ?: 'MANUAL-'.strtoupper(substr(hash('sha256', $idempotencyKey), 0, 20)),
                'reason' => trim($reason),
                'created_by' => $actor->id,
                'idempotency_key' => $idempotencyKey,
                'meta' => ['direction' => $direction, 'note' => $note === null ? null : trim($note)],
            ]);

            $wallet = BillingWallet::withoutGlobalScopes()->whereKey($wallet->id)->where('tenant_id', $tenant->id)->firstOrFail();

            return ['wallet' => $wallet, 'transaction' => $transaction, 'already_applied' => false];
        }, attempts: 3));
        if ($direction === 'credit') app(BillingCreditReceiptService::class)->issue($result['transaction'], 'manual_allocation', $actor->id);
        return $result;
    }

    /** Append a verified usage debit with the complete calculation evidence. */
    public function chargeUsage(
        Tenant $tenant,
        string $amount,
        string $currency,
        string $idempotencyKey,
        string $reference,
        int $sourceSnapshotId,
        array $evidence,
    ): array {
        return $this->withTenantMutex($tenant->id, fn (): array => DB::transaction(function () use ($tenant, $amount, $currency, $idempotencyKey, $reference, $sourceSnapshotId, $evidence): array {
            Tenant::withoutGlobalScopes()->whereKey($tenant->id)->lockForUpdate()->firstOrFail();
            $wallet = BillingWallet::withoutGlobalScopes()->firstOrCreate(
                ['tenant_id' => $tenant->id],
                ['balance' => '0.00', 'currency' => $currency],
            );
            $wallet = BillingWallet::withoutGlobalScopes()->whereKey($wallet->id)->where('tenant_id', $tenant->id)->lockForUpdate()->firstOrFail();

            if ($wallet->currency !== $currency) {
                throw ValidationException::withMessages(['currency' => ['The wallet currency does not match the charge currency. Configure a supported currency conversion before live charging.']]);
            }

            $existing = BillingWalletTransaction::withoutGlobalScopes()
                ->where('tenant_id', $tenant->id)
                ->where('idempotency_key', $idempotencyKey)
                ->first();
            if ($existing) return ['wallet' => $wallet, 'transaction' => $existing, 'already_applied' => true];

            $debit = bcsub('0', $amount, 2);
            $newBalance = bcadd((string) $wallet->balance, $debit, 2);
            $postpaid = DB::table('billing_postpaid_settings')->where('tenant_id', $tenant->id)->where('trusted', true)->first();
            $floor = $postpaid ? bcsub('0', (string) $postpaid->credit_limit, 2) : '0.00';
            if (bccomp($newBalance, $floor, 2) < 0) {
                throw ValidationException::withMessages(['balance' => ['The usage charge exceeds the available prepaid balance or approved postpaid credit limit.']]);
            }
            $wallet->forceFill(['balance' => $newBalance])->save();
            $transaction = BillingWalletTransaction::create([
                'tenant_id' => $tenant->id,
                'billing_wallet_id' => $wallet->id,
                'type' => 'usage_charge',
                'amount' => $debit,
                'balance_after' => $newBalance,
                'currency' => $currency,
                'reference' => $reference,
                'reason' => 'Verified Bunny usage charge.',
                'source_snapshot_id' => $sourceSnapshotId,
                'idempotency_key' => $idempotencyKey,
                'meta' => $evidence,
            ]);

            $wallet = BillingWallet::withoutGlobalScopes()->whereKey($wallet->id)->where('tenant_id', $tenant->id)->firstOrFail();
            return ['wallet' => $wallet, 'transaction' => $transaction, 'already_applied' => false];
        }, attempts: 3));
    }

    /** Append an upward or downward correction without rewriting prior charges. */
    public function adjustment(
        Tenant $tenant,
        string $signedAmount,
        string $currency,
        string $idempotencyKey,
        string $reference,
        int $sourceSnapshotId,
        string $reason,
        array $evidence,
    ): array {
        return $this->withTenantMutex($tenant->id, fn (): array => DB::transaction(function () use ($tenant, $signedAmount, $currency, $idempotencyKey, $reference, $sourceSnapshotId, $reason, $evidence): array {
            Tenant::withoutGlobalScopes()->whereKey($tenant->id)->lockForUpdate()->firstOrFail();
            $wallet = BillingWallet::withoutGlobalScopes()->where('tenant_id', $tenant->id)->lockForUpdate()->firstOrFail();
            if ($wallet->currency !== $currency) throw ValidationException::withMessages(['currency' => ['Wallet currency does not match the adjustment currency.']]);

            $existing = BillingWalletTransaction::withoutGlobalScopes()->where('tenant_id', $tenant->id)->where('idempotency_key', $idempotencyKey)->first();
            if ($existing) return ['wallet' => $wallet, 'transaction' => $existing, 'already_applied' => true];

            $balance = bcadd((string) $wallet->balance, $signedAmount, 2);
            $wallet->forceFill(['balance' => $balance])->save();
            $transaction = BillingWalletTransaction::create([
                'tenant_id' => $tenant->id,
                'billing_wallet_id' => $wallet->id,
                'type' => 'adjustment',
                'amount' => $signedAmount,
                'balance_after' => $balance,
                'currency' => $currency,
                'reference' => $reference,
                'reason' => $reason,
                'source_snapshot_id' => $sourceSnapshotId,
                'idempotency_key' => $idempotencyKey,
                'meta' => $evidence,
            ]);

            $wallet = BillingWallet::withoutGlobalScopes()->whereKey($wallet->id)->where('tenant_id', $tenant->id)->firstOrFail();
            return ['wallet' => $wallet, 'transaction' => $transaction, 'already_applied' => false];
        }, attempts: 3));
    }

    /**
     * Serialize writes for the same tenant on local filesystems. Database row
     * locks remain the cross-host authority; this mutex also makes SQLite's
     * database-wide writer lock safe in tests and single-host deployments.
     */
    private function withTenantMutex(int $tenantId, Closure $callback): mixed
    {
        $directory = storage_path('framework/locks');
        if (! is_dir($directory) && ! mkdir($directory, 0770, true) && ! is_dir($directory)) {
            throw new \RuntimeException('Unable to initialize billing wallet lock directory.');
        }

        $handle = fopen($directory.'/billing-wallet-tenant-'.$tenantId.'.lock', 'c');
        if ($handle === false) {
            throw new \RuntimeException('Unable to acquire billing wallet lock.');
        }

        try {
            if (! flock($handle, LOCK_EX)) {
                throw new \RuntimeException('Unable to acquire billing wallet lock.');
            }

            return $callback();
        } finally {
            flock($handle, LOCK_UN);
            fclose($handle);
        }
    }
}
