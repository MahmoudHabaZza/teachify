<?php

namespace App\Http\Controllers\Api\Platform\BunnyCenter;

use App\Http\Controllers\Controller;
use App\Models\MediaAsset;
use App\Models\PlatformAuditLog;
use App\Models\Tenant;
use App\Services\Bunny\BunnyClient;
use App\Services\Bunny\BunnyStreamService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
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
        $query = MediaAsset::withoutGlobalScope(\App\Models\Scopes\TenantScope::class)->where('tenant_id', $tenant->id)->where('provider', 'bunny')
            ->where('provider_service', 'stream')->where('type', 'video')->whereNotNull('external_id');
        $allAssets = $query->orderByDesc('id')->get(['id', 'external_id', 'bunny_video_id', 'title', 'original_filename', 'created_at']);
        $total = $allAssets->count();
        $accountBilling = Cache::remember('bunny-billing:account-live', 60, fn () => $this->account()->getData(true));
        $streamMeter = $accountBilling['stream_pull_zone'] ?? null;
        $videoUsage = $streamMeter
            ? $this->videoUsageFromLogs((int) $streamMeter['id'], $allAssets->map(fn ($asset) => (string) ($asset->bunny_video_id ?: $asset->external_id))->all(), $from, $to)
            : ['bytes' => [], 'available' => false, 'complete' => false, 'from' => null, 'to' => null];
        $effectiveRatePerByte = $streamMeter && (int) $streamMeter['bandwidth_bytes'] > 0
            ? (float) $streamMeter['cost'] / (int) $streamMeter['bandwidth_bytes']
            : null;
        $requestedLogStart = Carbon::parse($from, 'UTC')->startOfDay();
        $requestedLogEnd = Carbon::parse($to, 'UTC')->endOfDay()->min(Carbon::now('UTC'));
        $fullPeriodCovered = $videoUsage['available'] && $videoUsage['complete'] && $videoUsage['from'] !== null
            && Carbon::parse($videoUsage['from'])->lte($requestedLogStart)
            && Carbon::parse($videoUsage['to'])->gte($requestedLogEnd);
        $allVideos = [];
        $sumViews = 0;
        $sumBandwidth = 0;
        $sumAvailableAmount = 0.0;
        foreach ($allAssets as $asset) {
            $guid = (string) ($asset->bunny_video_id ?: $asset->external_id);
            $stats = Cache::remember('bunny-billing:'.sha1($library.'|'.$guid.'|'.$from.'|'.$to), 120, function () use ($library, $guid, $from, $to) {
                return $this->client->streamRequest('GET', 'library/'.$library.'/statistics?'.http_build_query([
                    'dateFrom' => Carbon::parse($from, 'UTC')->startOfDay()->toIso8601String(),
                    'dateTo' => Carbon::parse($to, 'UTC')->endOfDay()->toIso8601String(),
                    'videoGuid' => $guid,
                ]), ['operation' => "billing_video_stats {$guid}", 'timeout' => 18]);
            });
            $data = $stats['data'] ?? $stats;
            $views = $this->sumViews($data['viewsChart'] ?? []);
            $sumViews += $views;
            $deliveredBytes = $videoUsage['available'] && $videoUsage['complete']
                ? ($videoUsage['bytes'][strtolower($guid)] ?? 0)
                : null;
            if ($deliveredBytes !== null) $sumBandwidth += $deliveredBytes;
            $availableAmount = $deliveredBytes !== null && $effectiveRatePerByte !== null
                ? round($deliveredBytes * $effectiveRatePerByte, 6)
                : null;
            if ($availableAmount !== null) $sumAvailableAmount += $availableAmount;
            $allVideos[] = [
                'asset_id' => $asset->id, 'video_id' => $guid,
                'title' => $asset->title ?: $asset->original_filename ?: $guid,
                'uploaded_at' => $asset->created_at?->toIso8601String(),
                'views' => $views,
                'bandwidth_bytes' => $deliveredBytes,
                'available_amount' => $availableAmount,
                'amount' => $fullPeriodCovered ? $availableAmount : null,
            ];
        }
        $videos = array_slice($allVideos, ($page - 1) * $perPage, $perPage);
        $settlements = DB::table('bunny_billing_settlements')->where('tenant_id', $tenant->id)->orderByDesc('settled_at')->limit(50)->get();
        $overlap = DB::table('bunny_billing_settlements')->where('tenant_id', $tenant->id)->whereDate('date_from', '<=', $to)->whereDate('date_to', '>=', $from)->exists();

        return response()->json([
            'tenant' => ['id' => $tenant->id, 'name' => $tenant->name], 'period' => ['from' => $from, 'to' => $to],
            'summary' => [
                'views' => $sumViews, 'bandwidth_bytes' => $videoUsage['available'] && $videoUsage['complete'] ? $sumBandwidth : null,
                'amount' => $fullPeriodCovered && $effectiveRatePerByte !== null ? round($sumAvailableAmount, 6) : null,
                'available_amount' => $videoUsage['available'] && $videoUsage['complete'] && $effectiveRatePerByte !== null ? round($sumAvailableAmount, 6) : null,
                'videos_on_page' => count($videos), 'videos_total' => $total,
            ],
            'videos' => $videos, 'video_delivery_logs' => [
                'available' => $videoUsage['available'], 'complete' => $videoUsage['complete'], 'covers_period' => $fullPeriodCovered,
                'from' => $videoUsage['from'], 'to' => $videoUsage['to'],
                'rate_per_gb' => $streamMeter && (int) $streamMeter['bandwidth_bytes'] > 0
                    ? round((float) $streamMeter['cost'] / ((int) $streamMeter['bandwidth_bytes'] / 1_000_000_000), 6) : null,
            ],
            'page' => $page, 'per_page' => $perPage, 'pages' => (int) ceil($total / $perPage),
            'settlement_blocked' => $overlap, 'settlements' => $settlements,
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

    private function sumViews(array $chart): int
    {
        $sum = 0;
        foreach ($chart as $point) {
            if (is_numeric($point)) $sum += (int) $point;
            elseif (is_array($point)) $sum += (int) ($point['views'] ?? $point['value'] ?? $point['total'] ?? 0);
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
