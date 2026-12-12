<?php

namespace App\Console\Commands;

use App\Services\Billing\BunnyInvoiceCheckService;
use Illuminate\Console\Command;
use Throwable;

class BunnyInvoiceCheckCommand extends Command
{
    protected $signature = 'billing:bunny-invoice-check {billing_period : UTC billing month in YYYY-MM format} {pull_zone_id : Bunny Pull Zone ID} {invoice_amount : Actual Bunny invoice amount} {--currency=USD : Bunny account invoice currency} {--notes= : Optional reconciliation note}';
    protected $description = 'Compare an actual Bunny Pull Zone invoice amount with its exact stored MonthlyUsage value.';

    public function handle(BunnyInvoiceCheckService $checks): int
    {
        try {
            $result = $checks->check(
                (string) $this->argument('billing_period'),
                (int) $this->argument('pull_zone_id'),
                (string) $this->argument('invoice_amount'),
                (string) $this->option('currency'),
                null,
                $this->option('notes') ? (string) $this->option('notes') : null,
            );
            $this->table(['Field', 'Value'], [
                ['Billing period (UTC)', $this->argument('billing_period')],
                ['Pull Zone ID', $this->argument('pull_zone_id')],
                ['Invoice amount', $result['invoice_amount'].' '.$result['currency']],
                ['Bunny MonthlyUsage', $result['reported_monthly_usage'].' '.$result['currency']],
                ['Variance (invoice - Bunny)', $result['variance'].' '.$result['currency']],
                ['Raw snapshot ID', $result['raw_snapshot_id']],
                ['Check ID', $result['id']],
            ]);
            return self::SUCCESS;
        } catch (Throwable $exception) {
            $this->error($exception->getMessage());
            return self::FAILURE;
        }
    }
}
