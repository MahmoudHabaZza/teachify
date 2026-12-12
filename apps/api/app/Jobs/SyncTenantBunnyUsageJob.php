<?php

namespace App\Jobs;

use App\Models\Tenant;
use App\Queue\Middleware\SetTenantContext;
use App\Queue\Middleware\SetCorrelationContext;
use App\Services\Billing\BunnyTenantSyncService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Throwable;

class SyncTenantBunnyUsageJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    public function __construct(public readonly int $tenantId) {}

    public function middleware(): array
    {
        return [new SetTenantContext($this->tenantId), new SetCorrelationContext];
    }

    public function backoff(): array { return [30, 120, 600]; }

    public function handle(BunnyTenantSyncService $sync): void
    {
        $tenant = Tenant::query()->findOrFail($this->tenantId);
        $sync->sync($tenant);
    }

    public function failed(Throwable $exception): void
    {
        report($exception);
    }
}
