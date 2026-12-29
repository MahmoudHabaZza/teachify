<?php

namespace App\Services\Billing;

use App\Models\Tenant;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class BillingVoucherService
{
    public function __construct(private readonly BillingMethodSettingsService $methods, private readonly BillingWalletService $wallets, private readonly BillingCreditReceiptService $receipts) {}

    /** @return array{batch_id:int,codes:array<int,string>} Plaintext codes are returned once and never persisted. */
    public function generateBatch(array $data, User $actor): array
    {
        return DB::transaction(function () use ($data, $actor): array {
        $batchId = DB::table('billing_voucher_batches')->insertGetId([
            'label' => $data['label'], 'quantity' => count($data['codes']), 'value' => $data['value'], 'currency' => strtoupper($data['currency']),
            'expires_at' => $data['expires_at'] ?? null, 'restricted_tenant_id' => $data['tenant_id'] ?? null,
            'created_by' => $actor->id, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $codes = [];
        foreach ($data['codes'] as $_) {
            $code = $this->newCode();
            $codes[] = $code;
            DB::table('billing_vouchers')->insert([
                'batch_id' => $batchId, 'code_hash' => hash('sha256', $code), 'currency' => strtoupper($data['currency']),
                'value' => $data['value'], 'expires_at' => $data['expires_at'] ?? null, 'restricted_tenant_id' => $data['tenant_id'] ?? null,
                'ledger_idempotency_key' => 'voucher:'.$batchId.':'.hash('sha256', $code), 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        DB::table('billing_payment_audits')->insert(['actor_id' => $actor->id, 'action' => 'voucher_batch_generated', 'subject_type' => 'voucher_batch', 'subject_id' => (string) $batchId, 'data' => json_encode(['quantity' => count($codes), 'currency' => $data['currency'], 'value' => $data['value']], JSON_THROW_ON_ERROR), 'created_at' => now()]);
        return ['batch_id' => $batchId, 'codes' => $codes];
        }, attempts: 3);
    }

    /**
     * Validate a code for a tenant without redeeming it. Allows callers (e.g.
     * Bunny USD vouchers) to enforce extra capacity limits before crediting.
     */
    public function inspect(Tenant $tenant, string $rawCode): object
    {
        if (! $this->methods->enabled('voucher', $tenant->id)) {
            throw ValidationException::withMessages(['voucher' => ['Voucher redemption is disabled.']]);
        }
        $code = strtoupper(preg_replace('/[^A-Z0-9]/', '', $rawCode) ?? '');
        if (! $this->validChecksum($code)) {
            throw ValidationException::withMessages(['voucher' => ['Voucher code is invalid.']]);
        }
        $voucher = DB::table('billing_vouchers')->where('code_hash', hash('sha256', $code))->first();
        if (! $voucher) {
            throw ValidationException::withMessages(['voucher' => ['Voucher is unavailable or not valid for this tenant.']]);
        }
        if ($voucher->redeemed_at) {
            throw ValidationException::withMessages(['voucher' => ['This voucher has already been redeemed.']]);
        }
        if ($voucher->revoked_at || DB::table('billing_voucher_batches')->where('id', $voucher->batch_id)->whereNotNull('revoked_at')->exists()) {
            throw ValidationException::withMessages(['voucher' => ['This voucher has been revoked.']]);
        }
        if ($voucher->expires_at && now()->greaterThan($voucher->expires_at)) {
            throw ValidationException::withMessages(['voucher' => ['This voucher has expired.']]);
        }
        if ($voucher->restricted_tenant_id && (int) $voucher->restricted_tenant_id !== $tenant->id) {
            throw ValidationException::withMessages(['voucher' => ['This voucher is not valid for this tenant.']]);
        }
        $wallet = $this->wallets->wallet($tenant);
        if ($wallet->currency !== $voucher->currency) {
            throw ValidationException::withMessages(['voucher' => ['Voucher currency does not match your wallet.']]);
        }

        return $voucher;
    }

    public function redeem(Tenant $tenant, User $user, string $rawCode, string $ip): array
    {
        if (! $this->methods->enabled('voucher', $tenant->id)) throw ValidationException::withMessages(['voucher' => ['Voucher redemption is disabled.']]);
        $code = strtoupper(preg_replace('/[^A-Z0-9]/', '', $rawCode) ?? '');
        $ipHash = hash('sha256', $ip);
        $locked = DB::table('billing_voucher_attempts')->where(fn ($q) => $q->where('tenant_id', $tenant->id)->orWhere('ip_hash', $ipHash))->where('succeeded', false)->where('created_at', '>=', now()->subMinutes(15))->count() >= 10;
        if ($locked) throw ValidationException::withMessages(['voucher' => ['Too many voucher attempts. Try again in 15 minutes.']]);

        if (! $this->validChecksum($code)) {
            $this->logAttempt($tenant->id, $user->id, $ipHash, hash('sha256', $code), false, 'checksum');
            throw ValidationException::withMessages(['voucher' => ['Voucher code is invalid.']]);
        }
        $codeHash = hash('sha256', $code);
        try {
            return DB::transaction(function () use ($tenant, $user, $ipHash, $codeHash): array {
            $voucher = DB::table('billing_vouchers')->where('code_hash', $codeHash)->lockForUpdate()->first();
            if (! $voucher) return $this->failed($tenant->id, $ipHash, $codeHash, 'unknown');
            if ($voucher->redeemed_at) return $this->failed($tenant->id, $ipHash, $codeHash, 'redeemed');
            if ($voucher->revoked_at || DB::table('billing_voucher_batches')->where('id', $voucher->batch_id)->whereNotNull('revoked_at')->exists()) return $this->failed($tenant->id, $ipHash, $codeHash, 'revoked');
            if ($voucher->expires_at && now()->greaterThan($voucher->expires_at)) return $this->failed($tenant->id, $ipHash, $codeHash, 'expired');
            if ($voucher->restricted_tenant_id && (int) $voucher->restricted_tenant_id !== $tenant->id) return $this->failed($tenant->id, $ipHash, $codeHash, 'tenant_restriction');
            $wallet = $this->wallets->wallet($tenant);
            if ($wallet->currency !== $voucher->currency) return $this->failed($tenant->id, $ipHash, $codeHash, 'currency');
            $result = $this->wallets->credit($tenant, (string) $voucher->value, $voucher->currency, 'voucher_redeem', $voucher->ledger_idempotency_key, 'VOUCHER-'.$voucher->id, 'Voucher redemption.', $user, ['voucher_id' => $voucher->id, 'voucher_batch_id' => $voucher->batch_id]);
            DB::table('billing_voucher_redemptions')->insert(['voucher_id' => $voucher->id, 'tenant_id' => $tenant->id, 'user_id' => $user->id, 'wallet_transaction_id' => $result['transaction']->id, 'redeemed_at' => now()]);
            DB::table('billing_vouchers')->where('id', $voucher->id)->update(['redeemed_at' => now(), 'redeemed_by_tenant_id' => $tenant->id, 'redeemed_by_user_id' => $user->id, 'updated_at' => now()]);
            $this->receipts->issue($result['transaction'], 'voucher');
            $this->logAttempt($tenant->id, $user->id, $ipHash, $codeHash, true, null);
            return $result;
            }, attempts: 3);
        } catch (ValidationException $exception) {
            $this->logAttempt($tenant->id, $user->id, $ipHash, $codeHash, false, 'invalid_or_unavailable');
            throw $exception;
        }
    }

    private function failed(int $tenantId, string $ipHash, string $codeHash, string $reason): never
    {
        throw ValidationException::withMessages(['voucher' => ['Voucher is unavailable or not valid for this tenant.']]);
    }

    private function logAttempt(?int $tenantId, int $userId, string $ipHash, string $codeHash, bool $success, ?string $reason): void
    {
        DB::table('billing_voucher_attempts')->insert(['tenant_id' => $tenantId, 'user_id' => $userId, 'ip_hash' => $ipHash, 'code_hash' => $codeHash, 'succeeded' => $success, 'failure_reason' => $reason, 'created_at' => now()]);
    }

    private function newCode(): string
    {
        $bytes = random_bytes(16);
        $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
        $bits = '';
        foreach (str_split($bytes) as $byte) $bits .= str_pad(decbin(ord($byte)), 8, '0', STR_PAD_LEFT);
        $body = '';
        foreach (str_split($bits, 5) as $chunk) $body .= $alphabet[bindec(str_pad($chunk, 5, '0'))];
        $check = strtoupper(base_convert((string) (crc32($body) % 1024), 10, 32));
        return 'VCH'.$body.str_pad($check, 2, '0', STR_PAD_LEFT);
    }

    private function validChecksum(string $code): bool
    {
        if (! preg_match('/^VCH[A-Z2-7]{26}[A-Z0-9]{2}$/', $code)) return false;
        $body = substr($code, 3, 26);
        $check = strtoupper(base_convert((string) (crc32($body) % 1024), 10, 32));
        return hash_equals(str_pad($check, 2, '0', STR_PAD_LEFT), substr($code, -2));
    }
}
