<?php

namespace App\Services\Billing;

use App\Models\BillingWalletTransaction;
use Illuminate\Support\Facades\DB;

class BillingCreditReceiptService
{
    public function issue(BillingWalletTransaction $transaction, string $method, ?int $approverId = null): array
    {
        return DB::transaction(function () use ($transaction, $method, $approverId): array {
            $existing = DB::table('billing_credit_receipts')->where('wallet_transaction_id', $transaction->id)->first();
            if ($existing) return (array) $existing;

            DB::table('billing_receipt_sequences')->insertOrIgnore(['series' => 'TOPUP', 'next_number' => 1]);
            $sequence = DB::table('billing_receipt_sequences')->where('series', 'TOPUP')->lockForUpdate()->first();
            $number = (int) $sequence->next_number;
            DB::table('billing_receipt_sequences')->where('series', 'TOPUP')->update(['next_number' => $number + 1]);
            $receiptNumber = 'TR-'.now('UTC')->format('Y').'-'.str_pad((string) $number, 8, '0', STR_PAD_LEFT);
            $id = DB::table('billing_credit_receipts')->insertGetId([
                'tenant_id' => $transaction->tenant_id,
                'wallet_transaction_id' => $transaction->id,
                'receipt_number' => $receiptNumber,
                'method' => $method,
                'reference' => $transaction->reference,
                'approved_by' => $approverId,
                'issued_at' => now('UTC'),
                'created_at' => now(), 'updated_at' => now(),
            ]);
            return (array) DB::table('billing_credit_receipts')->find($id);
        }, attempts: 3);
    }
}
