<?php

namespace App\Services\Billing;

use App\Models\BunnyFeatureViolation;
use App\Models\BunnyRawSnapshot;
use App\Models\Tenant;
use App\Models\TenantBunnySetting;
use App\Models\UsageSnapshot;
use App\Services\Bunny\BunnyService;
use App\Services\Bunny\DTO\BunnyApiResponse;
use App\Services\Bunny\DTO\BunnyLibraryDetails;
use App\Services\Bunny\Exceptions\BunnyApiException;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Throwable;

class BunnyTenantSyncService
{
    public function __construct(
        private readonly BunnyService $bunny,
        private readonly BunnyRawSnapshotWriter $snapshots,
        private readonly BunnyUsageDeriver $deriver,
        private readonly BillingAlertService $alerts,
    ) {}

    /** @return array{tenant_id:int, snapshots:int, videos:int, synced_at:string, status:string} */
    public function sync(Tenant $tenant, ?string $dateFrom = null, ?string $dateTo = null): array
    {
        $setting = TenantBunnySetting::query()->where('tenant_id', $tenant->id)->firstOrFail();
        if (! $setting->enabled) throw new \RuntimeException('Tenant Bunny library is disabled pending configuration or review.');

        $now = CarbonImmutable::now('UTC');
        $from = CarbonImmutable::parse($dateFrom ?? $now->startOfMonth()->toIso8601String(), 'UTC')->startOfDay();
        $to = CarbonImmutable::parse($dateTo ?? $now->toIso8601String(), 'UTC');
        if ($to->lessThan($from)) throw new \InvalidArgumentException('Sync range ends before it starts.');
        if ($from->lessThan($now->subYear())) throw new \InvalidArgumentException('Bunny Stream statistics are documented for the last year; older backfills are unavailable.');
        $fromUtc = $from->format('Y-m-d\TH:i:s\Z');
        $toUtc = $to->format('Y-m-d\TH:i:s\Z');
        $period = $from->format('Y-m');

        $stored = [];
        $capture = function (string $scope, callable $call) use ($tenant, $fromUtc, $toUtc, &$stored): BunnyRawSnapshot {
            /** @var BunnyApiResponse $response */
            $response = $call();
            $accountScope = in_array($scope, ['account_billing_details', 'billing_summary'], true);
            $snapshot = $this->snapshots->store($accountScope ? null : $tenant, $scope, $response, $fromUtc, $toUtc);
            $stored[] = $snapshot;
            if (! $response->successful()) throw new BunnyApiException($response);
            return $snapshot;
        };

        try {
            $librarySnapshot = $capture('library_details', fn () => $this->bunny->getLibrary($setting));
            $library = BunnyLibraryDetails::fromArray($librarySnapshot->payload);
            $pullZoneId = $library->pullZoneId;
            $storageZoneId = $library->storageZoneId;

            $videoSnapshots = [];
            $videos = [];
            $page = 1;
            do {
                $pageSnapshot = $capture('video_list', fn () => $this->bunny->listVideos($setting, $page));
                $videoSnapshots[] = $pageSnapshot;
                $videos = array_merge($videos, $pageSnapshot->payload['items'] ?? []);
                $totalItems = (int) ($pageSnapshot->payload['totalItems'] ?? count($videos));
                $page++;
            } while (count($videos) < $totalItems && $page <= 1000);
            if ($page > 1000) throw new \RuntimeException('Bunny video pagination exceeded the safety limit.');

            $libraryStats = $capture('library_statistics', fn () => $this->bunny->libraryStatistics($setting, $fromUtc, $toUtc));
            $videoStatistics = [];
            foreach ($videos as $video) {
                if (! is_array($video) || empty($video['guid'])) continue;
                $guid = (string) $video['guid'];
                $capture('video_storage', fn () => $this->bunny->videoStorage($setting, $guid));
                $videoStatistics[] = $capture('video_statistics', fn () => $this->bunny->videoStatistics($setting, $guid, $fromUtc, $toUtc));
            }

            $pullZoneStats = $capture('pull_zone_statistics', fn () => $this->bunny->pullZoneStatistics($pullZoneId, $fromUtc, $toUtc));
            $storageStats = $capture('storage_zone_statistics', fn () => $this->bunny->storageZoneStatistics($storageZoneId, $fromUtc, $toUtc));
            $accountBilling = $capture('account_billing_details', fn () => $this->bunny->accountBillingDetails());
            $billingSummary = $capture('billing_summary', fn () => $this->bunny->billingSummary());
            $capture('transcribing_statistics', fn () => $this->bunny->transcribingStatistics($setting, $fromUtc, $toUtc));
            $capture('drm_statistics', fn () => $this->bunny->drmStatistics($setting, $fromUtc, $toUtc));

            $zoneBilling = collect($billingSummary->billingSummaryRows())->first(fn ($item) => $item->pullZoneId === $pullZoneId);
            if ($zoneBilling === null) throw new \RuntimeException('Bunny Billing Summary did not return the tenant library PullZoneId with documented usage fields.');
            $zoneBilling = ['PullZoneId' => $zoneBilling->pullZoneId, 'MonthlyUsage' => $zoneBilling->monthlyUsage, 'MonthlyBandwidthUsed' => $zoneBilling->monthlyBandwidthUsedBytes];

            DB::transaction(function () use ($tenant, $librarySnapshot, $videoSnapshots, $videoStatistics, $libraryStats, $pullZoneStats, $storageStats, $billingSummary, $pullZoneId): void {
                $observedDate = $librarySnapshot->fetched_at->toDateString();
                UsageSnapshot::withoutGlobalScopes()
                    ->where('tenant_id', $tenant->id)
                    ->where('usage_date', $observedDate)
                    ->where('metric', 'storage')
                    ->whereIn('subject_type', ['video', 'unallocated'])
                    ->delete();
                UsageSnapshot::withoutGlobalScopes()->where('tenant_id', $tenant->id)->where('usage_date', $observedDate)->where('metric', 'video_rendition_storage')->delete();

                $this->deriver->fromSnapshot($tenant, $librarySnapshot);
                foreach ($videoSnapshots as $snapshot) $this->deriver->fromSnapshot($tenant, $snapshot);
                $this->deriver->fromSnapshot($tenant, $libraryStats);
                $this->deriver->fromSnapshot($tenant, $pullZoneStats);
                $this->deriver->fromSnapshot($tenant, $storageStats);
                $this->deriver->fromSnapshot($tenant, $billingSummary, $pullZoneId);
                if ($videoSnapshots !== []) $this->deriver->reconcileVideoStorage($tenant, $librarySnapshot, end($videoSnapshots));
                foreach ($videoStatistics as $snapshot) $this->deriver->fromSnapshot($tenant, $snapshot);
                $this->deriver->allocateEstimatedVideoBandwidth($tenant, $from, $to);
            });

            $featureViolations = $this->recordFeatureViolations($tenant, $setting, $librarySnapshot);
            $syncStatus = $featureViolations ? 'feature_violation' : 'success';
            $setting->forceFill(['last_synced_at' => now('UTC'), 'last_sync_status' => $syncStatus, 'last_sync_error' => null])->save();
            $this->alerts->resolve($tenant->id, 'bunny_sync_failed', $period);

            app(BillingChargePreviewService::class)->previewCurrentPeriod($tenant, $setting, $librarySnapshot, $billingSummary, $zoneBilling, $accountBilling->payload ?? [], $featureViolations ? 'non_approved_billable_feature' : null);

            return ['tenant_id' => $tenant->id, 'snapshots' => count($stored), 'videos' => count($videos), 'synced_at' => now('UTC')->toIso8601String(), 'status' => $syncStatus];
        } catch (Throwable $exception) {
            $setting->forceFill(['last_synced_at' => now('UTC'), 'last_sync_status' => 'failed', 'last_sync_error' => mb_substr($exception->getMessage(), 0, 2000)])->save();
            $this->alerts->raise($tenant->id, 'bunny_sync_failed', $period, 'Bunny usage sync failed. No charge may be applied.', ['error' => $exception->getMessage()], 'critical');
            throw $exception;
        }
    }

    public function auditLibraryFeatures(TenantBunnySetting $setting): bool
    {
        $tenant = $setting->tenant()->firstOrFail();
        $response = $this->bunny->getLibrary($setting);
        $snapshot = $this->snapshots->store($tenant, 'library_details_feature_audit', $response);
        if (! $response->successful()) throw new BunnyApiException($response);
        $violations = $this->recordFeatureViolations($tenant, $setting, $snapshot);
        $this->alerts->resolve($tenant->id, 'billable_feature_audit_failed', null);
        if ($setting->enabled || ! $violations) {
            $setting->forceFill(['last_sync_status' => $violations ? 'feature_violation' : 'feature_audited'])->save();
        }
        return $violations;
    }

    private function recordFeatureViolations(Tenant $tenant, TenantBunnySetting $setting, BunnyRawSnapshot $snapshot): bool
    {
        $library = $snapshot->payload;
        $features = [
            'premium_encoding' => ! $setting->approved_premium_encoding && (! array_key_exists('EncodingTier', $library) || (int) $library['EncodingTier'] !== 0),
            'transcribing' => ! $setting->approved_transcribing && (! array_key_exists('EnableTranscribing', $library) || $library['EnableTranscribing'] !== false),
            'enterprise_drm' => ! $setting->approved_enterprise_drm && (! array_key_exists('EnableDRM', $library) || ! array_key_exists('DrmVersion', $library) || ($library['EnableDRM'] === true && (int) $library['DrmVersion'] === 1)),
        ];

        $hasViolation = false;
        foreach ($features as $feature => $enabled) {
            if (! $enabled) {
                BunnyFeatureViolation::withoutGlobalScopes()->where('tenant_id', $tenant->id)->where('feature', $feature)->whereNull('resolved_at')->update(['resolved_at' => now(), 'updated_at' => now()]);
                $this->alerts->resolve($tenant->id, 'billable_feature_enabled_'.$feature, null);
                continue;
            }

            $hasViolation = true;
            $query = BunnyFeatureViolation::withoutGlobalScopes()->where('tenant_id', $tenant->id)->where('feature', $feature)->whereNull('resolved_at');
            if (! $query->exists()) {
                BunnyFeatureViolation::create([
                    'tenant_id' => $tenant->id,
                    'feature' => $feature,
                    'observed_value' => (string) ($library[match ($feature) { 'premium_encoding' => 'EncodingTier', 'transcribing' => 'EnableTranscribing', default => 'DrmVersion' }] ?? 'unknown'),
                    'source_snapshot_id' => $snapshot->id,
                    'detected_at' => now('UTC'),
                ]);
            }
            $this->alerts->raise($tenant->id, 'billable_feature_enabled_'.$feature, null, "Non-approved Bunny billable feature enabled: {$feature}.", ['snapshot_id' => $snapshot->id], 'critical');
        }
        return $hasViolation;
    }
}
