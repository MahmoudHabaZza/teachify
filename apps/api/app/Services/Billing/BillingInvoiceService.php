<?php

namespace App\Services\Billing;

use App\Models\Tenant;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class BillingInvoiceService
{
    public function __construct(private readonly BillingRuntimeSettingService $runtime, private readonly BillingMethodSettingsService $methods) {}

    public function generate(Tenant $tenant, string $period): object
    {
        if ($period >= now('UTC')->format('Y-m')) throw ValidationException::withMessages(['period' => ['Invoices can only be generated for a closed billing month.']]);
        if ($this->runtime->mode() !== 'live' || $this->runtime->mode($tenant->id) !== 'live') {
            throw ValidationException::withMessages(['charging_mode' => [__('billing.postpaid_shadow_blocked')]]);
        }
        if (! $this->methods->enabled('postpaid', $tenant->id)) throw ValidationException::withMessages(['postpaid' => ['Postpaid invoicing is disabled for this tenant.']]);
        $settings = DB::table('billing_postpaid_settings')->where('tenant_id', $tenant->id)->first();
        if (! $settings || ! $settings->trusted) throw ValidationException::withMessages(['tenant' => ['Tenant is not approved for postpaid billing.']]);
        if (! DB::table('reconciliation_runs')->where('billing_period', $period)->where('status', 'reconciled')->exists()) throw ValidationException::withMessages(['period' => ['The period must be reconciled before invoicing.']]);
        if (DB::table('charge_previews')->where('tenant_id', $tenant->id)->where('billing_period', $period)->where('metric', 'bunny_monthly_usage_amount')->where('status', 'held')->exists()) throw ValidationException::withMessages(['period' => ['Held Pull Zone usage cannot be invoiced.']]);

        return DB::transaction(function () use ($tenant, $period, $settings): object {
            $existing = DB::table('billing_invoices')->where('tenant_id', $tenant->id)->where('billing_period', $period)->first();
            if ($existing) return $existing;
            $reconciledRunIds = DB::table('reconciliation_runs')->where('billing_period', $period)->where('status', 'reconciled')->pluck('id')->all();
            $transactions = DB::table('billing_wallet_transactions')->where('tenant_id', $tenant->id)
                ->whereIn('type', ['usage_charge', 'adjustment'])->where('meta->billing_period', $period)
                ->where('meta->charging_mode', 'live')->whereIn('meta->reconciliation_run_id', $reconciledRunIds)->orderBy('id')->get();
            if ($transactions->isEmpty()) throw ValidationException::withMessages(['period' => ['There are no live usage charges for this period.']]);
            $currency = $transactions->first()->currency;
            $total = '0.00';
            foreach ($transactions as $transaction) {
                if ($transaction->currency !== $currency) throw ValidationException::withMessages(['currency' => ['An invoice cannot mix currencies.']]);
                $total = bcsub($total, (string) $transaction->amount, 2);
            }
            if (bccomp($total, '0.00', 2) <= 0) throw ValidationException::withMessages(['period' => ['Invoice total must be positive.']]);
            DB::table('billing_receipt_sequences')->insertOrIgnore(['series' => 'INVOICE', 'next_number' => 1]);
            $sequence = DB::table('billing_receipt_sequences')->where('series', 'INVOICE')->lockForUpdate()->first();
            DB::table('billing_receipt_sequences')->where('series', 'INVOICE')->update(['next_number' => $sequence->next_number + 1]);
            $number = 'INV-'.now('UTC')->format('Y').'-'.str_pad((string) $sequence->next_number, 8, '0', STR_PAD_LEFT);
            $invoiceId = DB::table('billing_invoices')->insertGetId([
                'tenant_id' => $tenant->id, 'number' => $number, 'billing_period' => $period, 'currency' => $currency,
                'total' => $total, 'paid_amount' => '0.00', 'status' => 'open', 'due_at' => now()->addDays((int) $settings->grace_days), 'created_at' => now(), 'updated_at' => now(),
            ]);
            foreach ($transactions as $transaction) {
                $amount = bcsub('0', (string) $transaction->amount, 2);
                $evidence = json_decode($transaction->meta, true) ?: [];
                $segments = $evidence['price_segments'] ?? [];
                $segmentVersions = array_values(array_unique(array_map(fn ($segment) => (string) ($segment['pricing_version_id'] ?? ''), $segments)));
                if (count($segmentVersions) > 1) throw ValidationException::withMessages(['pricing' => ['Invoice lines require one effective unit price per period.']]);
                $unitPrice = (string) ($evidence['unit_price'] ?? ($segments[0]['unit_price'] ?? ''));
                $markup = (string) ($evidence['markup_percent'] ?? ($segments[0]['markup_percent'] ?? '0'));
                if ($unitPrice === '' || bccomp($unitPrice, '0', 8) <= 0) throw ValidationException::withMessages(['pricing' => ['Invoice calculation evidence does not contain an exact unit price.']]);
                $factor = bcmul($unitPrice, bcadd('1', bcdiv($markup, '100', 12), 12), 12);
                $units = bcdiv($amount, $factor, 8);
                DB::table('billing_invoice_lines')->insert([
                    'invoice_id' => $invoiceId, 'wallet_transaction_id' => $transaction->id,
                    'metric' => $evidence['metric'] ?? 'usage_adjustment', 'units' => $units,
                    'unit_price' => $unitPrice, 'amount' => $amount,
                    'units_data_quality' => $evidence['units_data_quality'] ?? 'exact',
                    'amount_data_quality' => $evidence['amount_data_quality'] ?? 'estimated',
                    'formula' => $evidence['formula'] ?? 'reconciled live ledger charge',
                    'evidence' => json_encode($evidence, JSON_THROW_ON_ERROR), 'created_at' => now(), 'updated_at' => now(),
                ]);
                DB::table('billing_receivable_accruals')->insert(['tenant_id' => $tenant->id, 'wallet_transaction_id' => $transaction->id, 'billing_period' => $period, 'amount' => $amount, 'currency' => $currency, 'invoice_id' => $invoiceId, 'created_at' => now(), 'updated_at' => now()]);
            }
            DB::table('billing_payment_audits')->insert(['tenant_id' => $tenant->id, 'action' => 'postpaid_invoice_generated', 'subject_type' => 'invoice', 'subject_id' => (string) $invoiceId, 'data' => json_encode(['number' => $number, 'period' => $period, 'total' => $total], JSON_THROW_ON_ERROR), 'created_at' => now()]);
            return DB::table('billing_invoices')->find($invoiceId);
        }, attempts: 3);
    }

    public function setPostpaid(Tenant $tenant, bool $trusted, string $limit, int $graceDays, string $policy, int $actorId): void
    {
        $wallet = DB::table('billing_wallets')->where('tenant_id', $tenant->id)->first();
        if ($trusted && $wallet && $wallet->currency !== $tenant->currency) throw ValidationException::withMessages(['currency' => ['Credit limit must use the tenant wallet currency.']]);
        DB::table('billing_postpaid_settings')->updateOrInsert(['tenant_id' => $tenant->id], ['trusted' => $trusted, 'credit_limit' => $limit, 'grace_days' => $graceDays, 'restriction_policy' => $policy, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('billing_payment_audits')->insert(['actor_id' => $actorId, 'tenant_id' => $tenant->id, 'action' => 'postpaid_settings_changed', 'subject_type' => 'tenant', 'subject_id' => (string) $tenant->id, 'data' => json_encode(['trusted' => $trusted, 'credit_limit' => $limit, 'grace_days' => $graceDays, 'restriction_policy' => $policy], JSON_THROW_ON_ERROR), 'created_at' => now()]);
    }
}
