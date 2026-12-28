<?php

namespace App\Console\Commands;

use App\Services\Billing\BunnyPrepaidWalletService;
use Illuminate\Console\Command;
use Throwable;

class SyncBunnyPrepaidChargesCommand extends Command
{
    protected $signature = 'billing:bunny-prepaid-sync {--force : Run even if automatic sync is disabled}';
    protected $description = 'Charge incremental Bunny invoice deltas to tenant prepaid wallets and refresh low-balance/exhaustion alerts.';

    public function handle(BunnyPrepaidWalletService $service): int
    {
        try {
            $result = $service->syncMonthCharges(null);
            $state = $result['notification_state']['state'] ?? null;
            $this->info('Bunny prepaid sync: applied='.($result['applied'] ? 'yes' : 'no')
                .' cumulative='.($result['cumulative_usd'] ?? 'n/a')
                .' delta='.($result['delta_usd'] ?? 'n/a')
                .' state='.($state ?? 'n/a')
                .(! empty($result['reason']) ? ' reason='.$result['reason'] : ''));
            return self::SUCCESS;
        } catch (Throwable $exception) {
            $this->error('Bunny prepaid sync failed: '.$exception->getMessage());
            return self::FAILURE;
        }
    }
}
