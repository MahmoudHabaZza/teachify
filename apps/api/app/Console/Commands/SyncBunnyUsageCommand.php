<?php

namespace App\Console\Commands;

use App\Jobs\SyncTenantBunnyUsageJob;
use App\Models\TenantBunnySetting;
use Illuminate\Console\Command;

class SyncBunnyUsageCommand extends Command
{
    protected $signature = 'billing:bunny-sync {--tenant= : Limit the sync to one tenant ID}';
    protected $description = 'Queue exact Bunny usage snapshots for enabled tenant libraries.';

    public function handle(): int
    {
        $query = TenantBunnySetting::withoutGlobalScopes()->where('enabled', true)->orderBy('tenant_id');
        if ($this->option('tenant')) $query->where('tenant_id', (int) $this->option('tenant'));
        $count = 0;
        $query->chunkById(100, function ($settings) use (&$count): void {
            foreach ($settings as $setting) {
                SyncTenantBunnyUsageJob::dispatch((int) $setting->tenant_id)->onQueue('billing');
                $count++;
            }
        }, 'tenant_id', 'tenant_id');
        $this->info("Queued {$count} enabled tenant Bunny usage sync(s).");
        return self::SUCCESS;
    }
}
