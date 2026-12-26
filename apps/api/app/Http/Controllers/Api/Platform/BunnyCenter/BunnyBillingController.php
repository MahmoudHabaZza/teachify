<?php

namespace App\Http\Controllers\Api\Platform\BunnyCenter;

use App\Http\Controllers\Controller;
use App\Models\MediaAsset;
use App\Models\PlatformAuditLog;
use App\Models\Tenant;
use App\Services\Bunny\BunnyClient;
use App\Services\Bunny\Exceptions\BunnyServiceException;
use App\Services\Bunny\BunnyStreamService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

class BunnyBillingController extends Controller
{
    public function __construct(private readonly BunnyClient $client, private readonly BunnyStreamService $stream) {}

    public function tenants(): JsonResponse
    {
        $tenants = Tenant::query()->orderBy('name')->get(['id', 'name', 'status']);
        // This is a cross-tenant platform report. MediaAsset's normal global
        // TenantScope expects a current tenant, which platform requests do not have.
        $videoCounts = MediaAsset::withoutGlobalScope(\App\Models\Scopes\TenantScope::class)->where('provider', 'bunny')->where('provider_service', 'stream')->where('type', 'video')
            ->whereNotNull('external_id')->selectRaw('tenant_id, count(*) as total')->groupBy('tenant_id')->pluck('total', 'tenant_id');
        return response()->json($tenants->map(fn ($tenant) => [
            'id' => $tenant->id, 'name' => $tenant->name, 'status' => $tenant->status,
            'videos' => (int) ($videoCounts[$tenant->id] ?? 0),
        ]));
    }

    /** Return live account billing and the exact Stream delivery pull-zone meter. */
    public function account(): JsonResponse
    {
        $settings = $this->client->settings();
        abort_unless(filled($settings->api_key) && filled($settings->library_id), 503, 'Bunny account billing credentials are not configured.');

        $headers = ['AccessKey' => $settings->api_key, 'Accept' => 'application/json'];
        $billingResponse = Http::withHeaders($headers)->timeout(20)->get('https://api.bunny.net/billing');
        abort_unless($billingResponse->successful(), 502, 'Bunny account billing could not be loaded. Check that the API key has Billing.Read permission.');
        $billing = $billingResponse->json() ?? [];

        $summaryResponse = Http::withHeaders($headers)->timeout(20)->get('https://api.bunny.net/billing/summary');
        abort_unless($summaryResponse->successful(), 502, 'Bunny bandwidth summary could not be loaded. Check that the API key has Billing.Read permission.');

        $streamZone = null;
        foreach ($summaryResponse->json() ?? [] as $meter) {
            $zoneId = (int) ($meter['PullZoneId'] ?? 0);
            if ($zoneId < 1) continue;
            $zoneResponse = Http::withHeaders($headers)->timeout(12)->get('https://api.bunny.net/pullzone/'.$zoneId);
            if (!$zoneResponse->successful()) continue;
            $zone = $zoneResponse->json() ?? [];
            if ((int) ($zone['VideoLibraryId'] ?? -1) === (int) $settings->library_id) {
                $streamZone = [
                    'id' => $zoneId,
                    'name' => $zone['Name'] ?? null,
                    'bandwidth_bytes' => (int) ($meter['MonthlyBandwidthUsed'] ?? 0),
                    'bandwidth_gb' => round(((int) ($meter['MonthlyBandwidthUsed'] ?? 0)) / 1_000_000_000, 4),
                    'cost' => round((float) ($meter['MonthlyUsage'] ?? $zone['MonthlyCharges'] ?? 0), 6),
                    'currency' => 'USD',
                    'period' => 'current_month',
                    'logging_enabled' => (bool) ($zone['EnableLogging'] ?? false),
                    'permanent_logging_enabled' => (bool) ($zone['LoggingSaveToStorage'] ?? false),
                ];
                break;
            }
        }

        return response()->json([
            'currency' => 'USD',
            'period' => ['from' => now('UTC')->startOfMonth()->toDateString(), 'to' => now('UTC')->toDateString()],
            'account' => [
                'month_charges' => (float) ($billing['ThisMonthCharges'] ?? 0),
                'all_pull_zones_bandwidth_bytes' => array_sum(array_map(fn ($row) => (int) ($row['MonthlyBandwidthUsed'] ?? 0), $summaryResponse->json() ?? [])),
                'account_traffic_cost' => (float) ($billing['MonthlyChargesEUTraffic'] ?? 0)
                    + (float) ($billing['MonthlyChargesUSTraffic'] ?? 0)
                    + (float) ($billing['MonthlyChargesASIATraffic'] ?? 0)
                    + (float) ($billing['MonthlyChargesAFTraffic'] ?? 0)
                    + (float) ($billing['MonthlyChargesSATraffic'] ?? 0),
                'storage_cost' => (float) ($billing['MonthlyChargesStorage'] ?? 0),
            ],
            'stream_pull_zone' => $streamZone,
            'source' => 'Bunny Core API: /billing, /billing/summary, /pullzone/{id}',
            'note' => $streamZone
                ? 'Bunny reports actual bandwidth and cost for the shared Stream delivery zone. It does not attribute those charges to individual videos or tenants.'
                : 'Bunny account billing is available, but the Stream delivery pull zone could not be matched to this library.',
        ]);
    }

    public function overview(Request $request, Tenant $tenant): JsonResponse
    {
        [$from, $to] = $this->period($request);
        $page = max(1, (int) $request->integer('page', 1));
        $perPage = min(50, max(1, (int) $request->integer('per_page', 25)));
        $settings = $this->client->settings();
        abort_unless($settings->hasStreamCredentials(), 503, 'بيانات Bunny Stream غير مكتملة.');
        $library = (string) $settings->library_id;
        // Bunny exposes these counters for the whole shared library only. Keep
        // them visibly separate from tenant-attributed measurements below.
        $libraryUsage = Cache::remember('bunny-billing:library:'.$library, 300, function () use ($library) {
            $data = $this->client->streamRequest('GET', 'library/'.$library, [
                'operation' => 'billing_library_usage', 'timeout' => 18,
            ]);
            $data = $data['data'] ?? $data;

            return [
                'videos' => (int) ($data['TotalVideos'] ?? $data['totalVideos'] ?? 0),
                'storage_bytes' => (int) ($data['StorageUsed'] ?? $data['storageUsed'] ?? 0),
                'bandwidth_bytes' => (int) ($data['BandwidthUsed'] ?? $data['bandwidthUsed'] ?? 0),
                'encoded_bytes' => (int) ($data['TotalEncodedSize'] ?? $data['totalEncodedSize'] ?? 0),
            ];
        });
        $query = MediaAsset::withoutGlobalScope(\App\Models\Scopes\TenantScope::class)->where('tenant_id', $tenant->id)->where('provider', 'bunny')
            ->where('provider_service', 'stream')->where('type', 'video')->whereNotNull('external_id');
        $total = (clone $query)->count();
        $videoGuids = (clone $query)->get(['external_id', 'bunny_video_id'])
            ->mapWithKeys(fn ($asset) => [(string) ($asset->bunny_video_id ?: $asset->external_id) => true])->all();
        $delivery = $this->deliveryCosts($settings, $from, $to);
        $tenantDeliveryBytes = 0;
        $tenantDeliveryAmount = 0.0;
        foreach ($videoGuids as $guid => $_) {
            $bytes = (int) ($delivery['bytes_by_video'][strtolower($guid)] ?? 0);
            $tenantDeliveryBytes += $bytes;
            $tenantDeliveryAmount += $bytes / 1_000_000_000 * (float) ($delivery['price_per_gb'] ?? 0);
        }
        $assets = $query->orderByDesc('id')->forPage($page, $perPage)->get(['id', 'external_id', 'bunny_video_id', 'title', 'original_filename', 'created_at']);
        $videos = [];
        $sumViews = 0;
        $sumWatchTime = 0.0;
        $statisticsAvailableCount = 0;
        foreach ($assets as $asset) {
            $guid = (string) ($asset->bunny_video_id ?: $asset->external_id);
            $stats = Cache::remember('bunny-billing:v2:'.sha1($library.'|'.$guid.'|'.$from.'|'.$to), 120, function () use ($library, $guid, $from, $to) {
                return $this->withMissingVideoFallback(
                    fn () => $this->client->streamRequest('GET', 'library/'.$library.'/statistics?'.http_build_query([
                        'dateFrom' => Carbon::parse($from, 'UTC')->startOfDay()->toIso8601String(),
                        'dateTo' => Carbon::parse($to, 'UTC')->endOfDay()->toIso8601String(),
                        'videoGuid' => $guid,
                    ]), ['operation' => "billing_video_stats {$guid}", 'timeout' => 18]),
                    ['data' => [], '_resource_found' => false],
                    $guid,
                    'statistics',
                );
            });
            $statisticsAvailable = ($stats['_resource_found'] ?? true) !== false;
            $data = $stats['data'] ?? $stats;
            $views = $this->sumViews($data['viewsChart'] ?? []);
            $watchTime = $this->sumChart($data['watchTimeChart'] ?? [], ['watchTime', 'value', 'total']);
            if ($statisticsAvailable) {
                $sumViews += $views;
                $sumWatchTime += $watchTime;
                $statisticsAvailableCount++;
            }
            $videoData = Cache::remember('bunny-billing:v2:video:'.sha1($library.'|'.$guid), 300, function () use ($library, $guid) {
                return $this->withMissingVideoFallback(
                    function () use ($library, $guid): array {
                        $video = $this->client->streamRequest('GET', 'library/'.$library.'/videos/'.$guid, [
                            'operation' => "billing_video_details {$guid}", 'timeout' => 18,
                        ]);
                        $video = $video['data'] ?? $video;

                        return [
                            'storage_bytes' => (int) ($video['storageSize'] ?? $video['StorageSize'] ?? 0),
                            'duration_seconds' => (float) ($video['length'] ?? $video['Length'] ?? 0),
                            'status' => $video['status'] ?? $video['Status'] ?? null,
                            'lifetime_views' => (int) ($video['views'] ?? $video['Views'] ?? 0),
                            'uploaded_at' => $video['dateUploaded'] ?? $video['DateUploaded'] ?? null,
                            'details_available' => true,
                        ];
                    },
                    ['storage_bytes' => 0, 'duration_seconds' => 0.0, 'status' => null, 'lifetime_views' => 0, 'uploaded_at' => null, 'details_available' => false],
                    $guid,
                    'details',
                );
            });
            $videos[] = [
                'asset_id' => $asset->id, 'video_id' => $guid,
                'title' => $asset->title ?: $asset->original_filename ?: $guid,
                'uploaded_at' => $videoData['uploaded_at'] ?? $asset->created_at?->toIso8601String(),
                'views' => $views, 'watch_time_seconds' => $watchTime,
                'storage_bytes' => $videoData['storage_bytes'], 'duration_seconds' => $videoData['duration_seconds'],
                'status' => $videoData['status'], 'lifetime_views' => $videoData['lifetime_views'],
                'statistics_available' => $statisticsAvailable,
                'details_available' => $videoData['details_available'] ?? true,
                'uploaded_at_source' => filled($videoData['uploaded_at'] ?? null) ? 'bunny' : 'platform_record',
                'delivery_bytes' => (int) ($delivery['bytes_by_video'][strtolower($guid)] ?? 0),
                'delivery_amount_usd' => $delivery['available']
                    ? round(((int) ($delivery['bytes_by_video'][strtolower($guid)] ?? 0)) / 1_000_000_000 * (float) $delivery['price_per_gb'], 8)
                    : null,
            ];
        }
        $settlements = DB::table('bunny_billing_settlements')->where('tenant_id', $tenant->id)->orderByDesc('settled_at')->limit(50)->get();
        $overlap = DB::table('bunny_billing_settlements')->where('tenant_id', $tenant->id)->whereDate('date_from', '<=', $to)->whereDate('date_to', '>=', $from)->exists();

        return response()->json([
            'tenant' => ['id' => $tenant->id, 'name' => $tenant->name], 'period' => ['from' => $from, 'to' => $to],
            'generated_at' => now('UTC')->toIso8601String(),
            'summary' => [
                'scope' => 'current_page',
                'views' => $sumViews, 'amount' => $delivery['available'] ? round($tenantDeliveryAmount, 8) : null,
                'delivery_bytes' => $delivery['available'] ? $tenantDeliveryBytes : null,
                'amount_currency' => 'USD', 'videos_on_page' => count($videos), 'videos_total' => $total,
                'statistics_available_videos' => $statisticsAvailableCount,
                'watch_time_seconds' => $sumWatchTime,
            ],
            'library_totals' => $libraryUsage,
            'delivery_billing' => [
                'available' => $delivery['available'],
                'reason' => $delivery['reason'],
                'tier' => $delivery['tier'],
                'price_per_gb' => $delivery['price_per_gb'],
                'measured_from' => $delivery['measured_from'],
                'measured_to' => $delivery['measured_to'],
                'library_monthly_traffic_bytes' => $delivery['library_monthly_traffic_bytes'],
                'source' => 'Bunny CDN request logs (bytesSent)',
            ],
            'videos' => $videos, 'page' => $page, 'per_page' => $perPage, 'pages' => (int) ceil($total / $perPage),
            'settlement_blocked' => $overlap || ! $delivery['available'], 'settlements' => $settlements,
        ]);
    }

    public function settle(Request $request, Tenant $tenant): JsonResponse
    {
        throw ValidationException::withMessages([
            'billing' => 'Bunny Stream statistics do not expose exact billed bandwidth or costs per tenant for this shared account. A financial settlement cannot be recorded accurately yet.',
        ]);
    }

    public function deleteVideo(Request $request, Tenant $tenant, string $video): JsonResponse
    {
        $asset = MediaAsset::withoutGlobalScope(\App\Models\Scopes\TenantScope::class)->where('tenant_id', $tenant->id)->where('provider', 'bunny')
            ->where('provider_service', 'stream')->where('type', 'video')
            ->where(fn ($query) => $query->where('external_id', $video)->orWhere('bunny_video_id', $video))->firstOrFail();
        $this->stream->deleteVideo($video);
        $asset->delete();
        $this->audit($request, 'bunny_billing.video_deleted', 'media_asset', $asset->id, ['tenant_id' => $tenant->id, 'video_id' => $video]);
        return response()->json(['deleted' => true]);
    }

    public function settlementItems(Tenant $tenant, int $settlement): JsonResponse
    {
        $record = DB::table('bunny_billing_settlements')->where('tenant_id', $tenant->id)->where('id', $settlement)->first();
        abort_unless($record, 404);
        return response()->json(DB::table('bunny_billing_settlement_items')->where('settlement_id', $record->id)
            ->orderByDesc('views')->get(['bunny_video_id', 'title', 'views', 'amount']));
    }

    /** @param callable(): array<string, mixed> $request @param array<string, mixed> $fallback @return array<string, mixed> */
    private function withMissingVideoFallback(callable $request, array $fallback, string $videoGuid, string $resource): array
    {
        try {
            return $request();
        } catch (BunnyServiceException $exception) {
            if ($exception->getCode() !== 404) {
                throw $exception;
            }

            Log::channel('bunny')->warning('Bunny billing video resource was not found; using empty data.', [
                'video_id' => $videoGuid,
                'resource' => $resource,
            ]);

            return $fallback;
        }
    }

    private function period(Request $request): array
    {
        $data = $request->validate([
            'from' => ['required', 'date_format:Y-m-d'], 'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from', 'before_or_equal:today'],
        ]);
        if (Carbon::parse($data['from'])->lt(now()->subYear()->startOfDay())) {
            throw ValidationException::withMessages(['from' => 'Bunny يحتفظ بإحصائيات المشاهدة لمدة سنة فقط؛ اختر تاريخًا ضمن آخر 12 شهرًا.']);
        }
        return [$data['from'], $data['to']];
    }

    /**
     * Stream statistics report views and watch time, not billed delivery bytes.
     * Bunny's CDN log API exposes bytes actually sent and the video GUID in each
     * request path, but retains only a rolling three-day window.
     *
     * @return array{available: bool, reason: ?string, tier: ?string, price_per_gb: ?float, measured_from: ?string, measured_to: ?string, library_monthly_traffic_bytes: ?int, bytes_by_video: array<string, int>}
     */
    private function deliveryCosts(\App\Models\PlatformBunnySetting $settings, string $from, string $to): array
    {
        $empty = [
            'available' => false, 'reason' => 'Bunny delivery logs are unavailable for this period.',
            'tier' => null, 'price_per_gb' => null, 'measured_from' => null, 'measured_to' => null,
            'library_monthly_traffic_bytes' => null, 'bytes_by_video' => [],
        ];
        if (blank($settings->api_key)) {
            $empty['reason'] = 'Bunny account API key is required to query delivery logs.';
            return $empty;
        }

        $now = Carbon::now('UTC');
        $measuredFrom = Carbon::parse($from, 'UTC')->startOfDay();
        $measuredTo = Carbon::parse($to, 'UTC')->addDay()->startOfDay()->min($now);
        if ($measuredFrom->lt($now->copy()->subHours(71)) || $measuredTo->lte($measuredFrom)
            || $measuredTo->diffInSeconds($measuredFrom) > 71 * 3600
            || $measuredFrom->month !== $measuredTo->copy()->subSecond()->month) {
            $empty['reason'] = 'Bunny retains raw delivery logs for three days. Choose dates within the current month and the latest 71 hours.';
            return $empty;
        }

        $cacheKey = 'bunny-billing:delivery:'.sha1($settings->library_id.'|'.$measuredFrom->toIso8601String().'|'.$measuredTo->toIso8601String());
        try {
            $result = Cache::remember($cacheKey, 60, function () use ($settings, $measuredFrom, $measuredTo) {
                $libraryResponse = Http::withHeader('AccessKey', (string) $settings->api_key)
                    ->timeout(15)->get('https://api.bunny.net/videolibrary/'.urlencode((string) $settings->library_id));
                if (! $libraryResponse->successful()) {
                    throw new \RuntimeException('Bunny Core API could not return the video library billing settings.');
                }
                $library = $libraryResponse->json();
                $pullZoneId = $library['PullZoneId'] ?? null;
                if (! $pullZoneId) {
                    throw new \RuntimeException('Bunny did not return a Pull Zone for this Stream library.');
                }

                $bytesByVideo = [];
                $offset = 0;
                $hasMore = true;
                $pageCount = 0;
                while ($hasMore && $pageCount < 20) {
                    $response = Http::withHeader('AccessKey', (string) $settings->api_key)->timeout(25)->get(
                        'https://logging.bunnycdn.com/v2/pullzones/'.urlencode((string) $pullZoneId).'/logs',
                        [
                            'from' => $measuredFrom->toIso8601String(), 'to' => $measuredTo->toIso8601String(),
                            'limit' => 10000, 'offset' => $offset,
                        ],
                    );
                    if (! $response->successful()) {
                        throw new \RuntimeException($response->json('error.message') ?: 'Bunny delivery logs could not be read.');
                    }
                    $payload = $response->json();
                    foreach (($payload['data'] ?? []) as $row) {
                        $path = (string) ($row['path'] ?? '');
                        if (preg_match('~(?:^|/)([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})(?:/|$)~i', $path, $match)) {
                            $guid = strtolower($match[1]);
                            $bytesByVideo[$guid] = ($bytesByVideo[$guid] ?? 0) + max(0, (int) ($row['bytesSent'] ?? 0));
                        }
                    }
                    $pagination = $payload['pagination'] ?? [];
                    $hasMore = (bool) ($pagination['hasMore'] ?? false);
                    $returned = count($payload['data'] ?? []);
                    $offset += $returned;
                    $pageCount++;
                    if ($returned === 0) $hasMore = false;
                }
                if ($hasMore) {
                    throw new \RuntimeException('Bunny returned more than 200,000 delivery log rows; narrow the date range.');
                }

                $monthlyTraffic = max(0, (int) ($library['TrafficUsage'] ?? 0));
                $pullZoneType = (int) ($library['PullZoneType'] ?? -1);
                $tier = match ($pullZoneType) {
                    0 => 'standard',
                    1 => 'volume',
                    default => 'unknown',
                };
                $pricePerGb = $tier === 'volume'
                    ? ($monthlyTraffic < 500_000_000_000_000 ? 0.005 : ($monthlyTraffic < 1_000_000_000_000_000 ? 0.004 : ($monthlyTraffic < 2_000_000_000_000_000 ? 0.002 : null)))
                    : null;

                return [
                    'bytes_by_video' => $bytesByVideo, 'tier' => $tier, 'price_per_gb' => $pricePerGb,
                    'library_monthly_traffic_bytes' => $monthlyTraffic,
                ];
            });

            if ($result['price_per_gb'] === null) {
                $empty['reason'] = match ($result['tier'] ?? null) {
                    'standard' => 'This library uses Standard delivery. Bunny prices vary by viewer region; regional log pricing is required before a reliable total can be shown.',
                    'volume' => 'The library monthly Volume usage is above the published price tiers. Contact Bunny for the applicable rate.',
                    default => 'Bunny returned an unrecognized Pull Zone pricing type. No cost estimate was calculated.',
                };
                $empty['tier'] = $result['tier'] ?? null;
                $empty['library_monthly_traffic_bytes'] = $result['library_monthly_traffic_bytes'] ?? null;
                return $empty;
            }

            return [
                'available' => true, 'reason' => null, 'tier' => $result['tier'], 'price_per_gb' => $result['price_per_gb'],
                'measured_from' => $measuredFrom->toIso8601String(), 'measured_to' => $measuredTo->toIso8601String(),
                'library_monthly_traffic_bytes' => $result['library_monthly_traffic_bytes'], 'bytes_by_video' => $result['bytes_by_video'],
            ];
        } catch (\Throwable $exception) {
            report($exception);
            $empty['reason'] = 'Bunny could not provide complete delivery logs for this period. No charge was estimated.';
            return $empty;
        }
    }

    private function sumViews(array $chart): int
    {
        return (int) round($this->sumChart($chart, ['views', 'value', 'total']));
    }

    private function sumChart(array $chart, array $keys): float
    {
        $sum = 0.0;
        foreach ($chart as $point) {
            if (is_numeric($point)) {
                $sum += (float) $point;
                continue;
            }
            if (is_array($point)) {
                foreach ($keys as $key) {
                    if (isset($point[$key]) && is_numeric($point[$key])) {
                        $sum += (float) $point[$key];
                        break;
                    }
                }
            }
        }
        return $sum;
    }

    /** Aggregate actual CDN response bytes by Stream video GUID from Bunny's retained request logs. */
    private function videoUsageFromLogs(int $pullZoneId, array $videoIds, string $from, string $to): array
    {
        $now = Carbon::now('UTC');
        $start = Carbon::parse($from, 'UTC')->startOfDay()->max($now->copy()->subDays(3));
        $end = Carbon::parse($to, 'UTC')->endOfDay()->min($now);
        $result = ['bytes' => [], 'available' => false, 'complete' => true, 'from' => null, 'to' => null];
        if ($start->gte($end)) return $result;

        $ids = array_fill_keys(array_map('strtolower', $videoIds), true);
        $result['from'] = $start->toIso8601String();
        $result['to'] = $end->toIso8601String();
        $offset = 0;
        $pageSize = 10000;
        $page = 0;
        do {
            try {
                $response = Http::withHeaders(['AccessKey' => $this->client->settings()->api_key, 'Accept' => 'application/json'])
                    ->timeout(25)
                    ->get("https://logging.bunnycdn.com/v2/pullzones/{$pullZoneId}/logs", [
                        'from' => $result['from'], 'to' => $result['to'], 'limit' => $pageSize, 'offset' => $offset,
                    ]);
            } catch (\Throwable) {
                $result['complete'] = false;
                return $result;
            }
            if (!$response->successful()) {
                $result['complete'] = false;
                return $result;
            }
            $result['available'] = true;
            $payload = $response->json() ?? [];
            foreach (($payload['data'] ?? []) as $row) {
                $url = (string) ($row['url'] ?? $row['path'] ?? '');
                if (preg_match_all('/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i', $url, $matches)) {
                    foreach ($matches[0] as $guid) {
                        $key = strtolower($guid);
                        if (isset($ids[$key])) $result['bytes'][$key] = ($result['bytes'][$key] ?? 0) + max(0, (int) ($row['bytesSent'] ?? 0));
                    }
                }
            }
            $pagination = $payload['pagination'] ?? [];
            $hasMore = (bool) ($pagination['hasMore'] ?? false);
            $offset += (int) ($pagination['returned'] ?? count($payload['data'] ?? []));
            $page++;
            if ($hasMore && $page >= 10) {
                $result['complete'] = false;
                return $result;
            }
        } while ($hasMore);

        return $result;
    }

    private function audit(Request $request, string $event, string $entity, int $id, array $metadata): void
    {
        PlatformAuditLog::query()->create([
            'platform_admin_id' => $request->user()->platformAdmin?->id,
            'event_type' => $event, 'entity_type' => $entity, 'entity_id' => $id, 'action' => $event,
            'metadata' => $metadata, 'ip_address' => $request->ip(), 'user_agent' => substr((string) $request->userAgent(), 0, 1000),
        ]);
    }
}
