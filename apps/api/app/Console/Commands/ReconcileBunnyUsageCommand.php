<?php

namespace App\Console\Commands;

use App\Services\Billing\BunnyReconciliationService;
use Illuminate\Console\Command;

class ReconcileBunnyUsageCommand extends Command
{
    protected $signature = 'billing:bunny-reconcile';
    protected $description = 'Compare configured tenant Pull Zone usage with Bunny account-level usage.';

    public function handle(BunnyReconciliationService $reconciliation): int
    {
        $run = $reconciliation->runDaily();
        $this->info("Reconciliation {$run->status}: bandwidth variance {$run->bandwidth_variance_bytes} bytes.");
        return self::SUCCESS;
    }
}
