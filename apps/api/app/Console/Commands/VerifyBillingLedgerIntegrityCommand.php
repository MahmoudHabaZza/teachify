<?php

namespace App\Console\Commands;

use App\Services\Billing\BillingIntegrityService;
use Illuminate\Console\Command;

class VerifyBillingLedgerIntegrityCommand extends Command
{
    protected $signature = 'billing:verify-integrity';
    protected $description = 'Check wallet balances against the append-only ledger and validate billing sequences.';

    public function handle(BillingIntegrityService $integrity): int
    {
        $result=$integrity->verify();
        $this->info('Billing integrity '.$result['status'].'; wallets='.$result['wallets_checked'].' sequences='.$result['sequences_checked'].' mismatches='.count($result['mismatches']).'.');
        return $result['status']==='healthy' ? self::SUCCESS : self::FAILURE;
    }
}
