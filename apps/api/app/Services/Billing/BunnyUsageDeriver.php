<?php

namespace App\Services\Billing;

use App\Models\BunnyRawSnapshot;
use App\Models\Tenant;
use App\Models\UsageSnapshot;
use App\Services\Bunny\DTO\BunnyApiResponse;
use DateTimeInterface;
use Illuminate\Support\Carbon;
use Carbon\CarbonImmutable;

class BunnyUsageDeriver
{
    public function fromSnapshot(Tenant $tenant, BunnyRawSnapshot $snapshot, ?int $pullZoneId = null): void
    {
        $payload = $snapshot->payload ?? [];
        $observedAt = $snapshot->fetched_at;

        if ($snapshot->scope === 'library_details') {
            $this->put($tenant, $observedAt->toDateString(), 'storage', 'library', 'library', (string) ($payload['StorageUsage'] ?? '0'), 'bytes', 'exact', 'Bunny Core GET /videolibrary/{id} StorageUsage returned for the library.', $snapshot, $observedAt);
            $this->put($tenant, $observedAt->toDateString(), 'video_count', 'library', 'library', (string) ($payload['VideoCount'] ?? '0'), 'videos', 'exact', 'Bunny Core GET /videolibrary/{id} VideoCount returned for the library.', $snapshot, $observedAt);
        }

        if ($snapshot->scope === 'video_list') {
            foreach (($payload['items'] ?? []) as $video) {
                if (! is_array($video) || empty($video['guid'])) continue;
                $this->put($tenant, $observedAt->toDateString(), 'storage', 'video', (string) $video['guid'], (string) ($video['storageSize'] ?? '0'), 'bytes', 'exact', 'Informational per-video value returned directly in Bunny Stream List Videos; never used as the charge basis.', $snapshot, $observedAt);
            }
        }

        if ($snapshot->scope === 'video_storage') {
            $videoGuid = null;
            if (preg_match('~/videos/([^/]+)/storage$~', parse_url($snapshot->endpoint, PHP_URL_PATH) ?: '', $matches) === 1) $videoGuid = rawurldecode($matches[1]);
            $data = is_array($payload['data'] ?? null) ? $payload['data'] : $payload;
            if ($videoGuid !== null) {
                foreach (($data['encoded'] ?? []) as $rendition => $details) {
                    if (! is_array($details) || ! (is_int($details['size'] ?? null) || (is_string($details['size'] ?? null) && ctype_digit($details['size'])))) continue;
                    $subjectId = $videoGuid.'|'.(string) ($details['resolution'] ?? $rendition).'|'.(string) ($details['codec'] ?? 'unknown');
                    $this->put($tenant, $observedAt->toDateString(), 'video_rendition_storage', 'rendition', $subjectId, (string) $details['size'], 'bytes', 'exact', 'Bunny Stream Get Video Storage Size Info encoded rendition size returned directly; informational only and not added to the library reconciliation total.', $snapshot, $observedAt);
                }
                foreach (['thumbnails', 'previews', 'originals', 'mp4Fallback', 'miscellaneous'] as $component) {
                    $value = $data[$component] ?? null;
                    if (! is_int($value) && ! (is_string($value) && ctype_digit($value))) continue;
                    $this->put($tenant, $observedAt->toDateString(), 'video_rendition_storage', 'rendition', $videoGuid.'|'.$component, (string) $value, 'bytes', 'exact', 'Bunny Stream Get Video Storage Size Info component size returned directly; informational only and not added to the library reconciliation total.', $snapshot, $observedAt);
                }
            }
        }

        if ($snapshot->scope === 'library_statistics') {
            $this->chart($tenant, $snapshot, $payload['viewsChart'] ?? [], 'views', 'views', 'Bunny Stream Get Video Statistics viewsChart; UTC daily library series.', $observedAt);
            $this->chart($tenant, $snapshot, $payload['watchTimeChart'] ?? [], 'watch_time', 'seconds', 'Bunny Stream Get Video Statistics watchTimeChart; UTC daily library series.', $observedAt);
        }

        if ($snapshot->scope === 'video_statistics') {
            $videoGuid = (string) ($snapshot->request_params['videoGuid'] ?? '');
            if ($videoGuid !== '') {
                $this->chart($tenant, $snapshot, $payload['viewsChart'] ?? [], 'views', 'views', 'Bunny Stream Get Video Statistics viewsChart filtered by videoGuid; UTC daily series.', $observedAt, 'video', $videoGuid);
                $this->chart($tenant, $snapshot, $payload['watchTimeChart'] ?? [], 'watch_time', 'seconds', 'Bunny Stream Get Video Statistics watchTimeChart filtered by videoGuid; UTC daily series.', $observedAt, 'video', $videoGuid);
            }
        }

        if ($snapshot->scope === 'pull_zone_statistics') {
            $this->chart($tenant, $snapshot, $payload['BandwidthUsedChart'] ?? [], 'bandwidth_statistics', 'bytes', 'Informational only: Bunny Core Get Statistics BandwidthUsedChart for the linked Pull Zone; not used for a financial charge.', $observedAt);
        }

        if ($snapshot->scope === 'storage_zone_statistics') {
            $this->chart($tenant, $snapshot, $payload['StorageUsedChart'] ?? [], 'storage_history', 'bytes', 'Bunny Core Get Storage Zone Statistics StorageUsedChart; UTC daily library storage series.', $observedAt);
        }

        if ($snapshot->scope === 'billing_summary') {
            $items = $payload;
            if (isset($payload['items']) && is_array($payload['items'])) $items = $payload['items'];
            foreach ($items as $item) {
                if (! is_array($item) || ! isset($item['PullZoneId'])) continue;
                if ($pullZoneId !== null && (int) $item['PullZoneId'] !== $pullZoneId) continue;
                $this->put($tenant, $observedAt->toDateString(), 'bandwidth_month_to_date', 'pull_zone', (string) $item['PullZoneId'], (string) ($item['MonthlyBandwidthUsed'] ?? '0'), 'bytes', 'exact', 'Cumulative value returned by Bunny Core Get Billing Summary for the tenant Pull Zone; charged as a monthly watermark delta only.', $snapshot, $observedAt);
                $usage = (new BunnyApiResponse($snapshot->endpoint, null, $snapshot->raw_body, $snapshot->http_status))->decimalForPullZone((int) $item['PullZoneId']);
                if ($usage !== null) {
                    $this->put($tenant, $observedAt->toDateString(), 'bunny_monthly_usage_amount', 'pull_zone', (string) $item['PullZoneId'], $usage, 'USD', 'exact', 'Bunny Core Get Billing Summary MonthlyUsage retained as a decimal string from the raw response. Currency/rate interpretation must match Bunny billing verification.', $snapshot, $observedAt);
                }
            }
        }
    }

    public function reconcileVideoStorage(Tenant $tenant, BunnyRawSnapshot $librarySnapshot, BunnyRawSnapshot $videoListSnapshot): void
    {
        $exactLibraryBytes = (string) ($librarySnapshot->payload['StorageUsage'] ?? '0');
        $videos = UsageSnapshot::withoutGlobalScopes()
            ->where('tenant_id', $tenant->id)
            ->whereDate('usage_date', $videoListSnapshot->fetched_at->toDateString())
            ->where('metric', 'storage')
            ->where('subject_type', 'video')
            ->get();

        $videoBytes = '0';
        foreach ($videos as $video) $videoBytes = bcadd($videoBytes, (string) $video->value, 8);
        $remainder = bcsub($exactLibraryBytes, $videoBytes, 8);
        if (bccomp($remainder, '0', 8) < 0) {
            throw new \RuntimeException('Per-video storageSize exceeded exact library StorageUsage; this snapshot cannot be reconciled safely.');
        }

        $this->put(
            $tenant,
            $videoListSnapshot->fetched_at->toDateString(),
            'storage',
            'unallocated',
            'unallocated',
            $remainder,
            'bytes',
            'exact',
            'Unallocated remainder = exact library StorageUsage minus the sum of direct per-video storageSize values. Video rows are informational only; charges use library-level StorageUsage.',
            $librarySnapshot,
            $videoListSnapshot->fetched_at,
        );
    }

    /** Allocate exact daily Pull Zone bandwidth to videos by exact view share; every row is visibly estimated. */
    public function allocateEstimatedVideoBandwidth(Tenant $tenant, CarbonImmutable $from, CarbonImmutable $to): void
    {
        $bandwidth = UsageSnapshot::withoutGlobalScopes()->where('tenant_id', $tenant->id)
            ->where('metric', 'bandwidth_statistics')->where('subject_type', 'library')
            ->whereDate('usage_date', '>=', $from->toDateString())->whereDate('usage_date', '<=', $to->toDateString())->get();
        $dates = $bandwidth->pluck('usage_date')->map(fn ($date) => Carbon::parse($date)->toDateString())->unique()->values();
        if ($dates->isEmpty()) return;

        UsageSnapshot::withoutGlobalScopes()->where('tenant_id', $tenant->id)
            ->whereIn('metric', ['bandwidth_estimated', 'bandwidth_unallocated'])
            ->whereDate('usage_date', '>=', $from->toDateString())->whereDate('usage_date', '<=', $to->toDateString())
            ->delete();

        foreach ($dates as $date) {
            $exactBytes = (string) $bandwidth->first(fn (UsageSnapshot $row) => Carbon::parse($row->usage_date)->toDateString() === $date)?->value;
            $source = $bandwidth->first(fn (UsageSnapshot $row) => Carbon::parse($row->usage_date)->toDateString() === $date);
            $videoViews = UsageSnapshot::withoutGlobalScopes()->where('tenant_id', $tenant->id)->whereDate('usage_date', $date)
                ->where('metric', 'views')->where('subject_type', 'video')->get();
            $totalViews = '0';
            foreach ($videoViews as $view) $totalViews = bcadd($totalViews, (string) $view->value, 0);
            $allocated = '0';

            if (bccomp($totalViews, '0', 0) > 0) {
                foreach ($videoViews as $view) {
                    $views = (string) $view->value;
                    if (bccomp($views, '0', 0) <= 0) continue;
                    $shareBytes = bcdiv(bcmul($exactBytes, $views, 0), $totalViews, 0);
                    $allocated = bcadd($allocated, $shareBytes, 0);
                    $this->put($tenant, $date, 'bandwidth_estimated', 'video', (string) $view->subject_id, $shareBytes, 'bytes', 'estimated', 'Estimated by exact video view share: exact Pull Zone daily bandwidth × this video exact daily views ÷ total exact daily video views. Rounded down to whole bytes. Video views source snapshot ID '.$view->source_snapshot_id.'.', $this->sourceFor($source), $source->observed_at);
                }
            }

            $remainder = bcsub($exactBytes, $allocated, 0);
            $this->put($tenant, $date, 'bandwidth_unallocated', 'unallocated', 'unallocated', $remainder, 'bytes', 'estimated', 'Exact Pull Zone daily bandwidth minus the sum of estimated per-video bandwidth. Includes traffic without a corresponding video view and integer-byte rounding remainder.', $this->sourceFor($source), $source->observed_at);
        }
    }

    private function sourceFor(UsageSnapshot $usage): BunnyRawSnapshot
    {
        return BunnyRawSnapshot::query()->findOrFail($usage->source_snapshot_id);
    }

    private function chart(Tenant $tenant, BunnyRawSnapshot $snapshot, mixed $chart, string $metric, string $unit, string $method, DateTimeInterface $observedAt, string $subjectType = 'library', string $subjectId = 'library'): void
    {
        if (! is_array($chart)) return;
        foreach ($chart as $timestamp => $value) {
            if (! is_numeric($value)) continue;
            try {
                $date = Carbon::parse((string) $timestamp, 'UTC')->utc()->toDateString();
            } catch (\Throwable) {
                continue;
            }
            $this->put($tenant, $date, $metric, $subjectType, $subjectId, (string) $value, $unit, 'exact', $method, $snapshot, $observedAt);
        }
    }

    private function put(Tenant $tenant, string $date, string $metric, string $subjectType, string $subjectId, string $value, string $unit, string $quality, string $method, BunnyRawSnapshot $source, DateTimeInterface $observedAt): void
    {
        UsageSnapshot::withoutGlobalScopes()->updateOrCreate(
            [
                'tenant_id' => $tenant->id,
                'usage_date' => $date,
                'metric' => $metric,
                'subject_type' => $subjectType,
                'subject_id' => $subjectId,
            ],
            [
                'value' => $value,
                'unit' => $unit,
                'data_quality' => $quality,
                'method' => $method,
                'source_snapshot_id' => $source->id,
                'observed_at' => $observedAt,
            ],
        );
    }

}
