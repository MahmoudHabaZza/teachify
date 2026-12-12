<?php

namespace App\Console\Commands;

use App\Services\Billing\BillingAlertService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class AlertHeldBunnyPeriodsCommand extends Command
{
    protected $signature = 'billing:bunny-held-alerts';
    protected $description = 'Alert platform administrators when Bunny billing periods exceed their configured hold time.';

    public function handle(BillingAlertService $alerts): int
    {
        $cutoff = now('UTC')->subHours(max(1, (int) config('billing.max_hold_hours', 72)));
        $periods = DB::table('charge_previews')->whereIn('status', ['held', 'shadow'])->whereNotNull('held_since')->where('held_since', '<=', $cutoff)->get();
        foreach ($periods as $preview) {
            $alerts->raise((int) $preview->tenant_id, 'billing_hold_exceeded', $preview->billing_period, 'Bunny usage has remained under review longer than the configured maximum hold.', [
                'metric' => $preview->metric,
                'expected_amount' => $preview->amount,
                'currency' => $preview->currency,
                'held_since' => $preview->held_since,
                'hold_reason' => $preview->hold_reason,
            ], 'critical');
        }
        $this->info('Checked '.count($periods).' held usage preview(s).');
        return self::SUCCESS;
    }
}
