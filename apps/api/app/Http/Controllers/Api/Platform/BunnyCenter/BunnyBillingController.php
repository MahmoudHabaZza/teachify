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
        $assets = $query->orderByDesc('id')->forPage($page, $perPage)->get(['id', 'external_id', 'bunny_video_id', 'title', 'original_filename', 'created_at']);
        $videos = [];
        $sumViews = 0;
        foreach ($assets as $asset) {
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
            $watchTime = $this->sumChart($data['watchTimeChart'] ?? [], ['watchTime', 'value', 'total']);
            $sumViews += $views;
            $videoData = Cache::remember('bunny-billing:video:'.sha1($library.'|'.$guid), 300, function () use ($library, $guid) {
                $video = $this->client->streamRequest('GET', 'library/'.$library.'/videos/'.$guid, [
                    'operation' => "billing_video_details {$guid}", 'timeout' => 18,
                ]);
                $video = $video['data'] ?? $video;

                return [
                    'storage_bytes' => (int) ($video['storageSize'] ?? $video['StorageSize'] ?? 0),
                    'duration_seconds' => (float) ($video['length'] ?? $video['Length'] ?? 0),
                    'status' => $video['status'] ?? $video['Status'] ?? null,
                    'lifetime_views' => (int) ($video['views'] ?? $video['Views'] ?? 0),
                ];
            });
            $videos[] = [
                'asset_id' => $asset->id, 'video_id' => $guid,
                'title' => $asset->title ?: $asset->original_filename ?: $guid,
                'uploaded_at' => $asset->created_at?->toIso8601String(),
                'views' => $views, 'watch_time_seconds' => $watchTime,
                'storage_bytes' => $videoData['storage_bytes'], 'duration_seconds' => $videoData['duration_seconds'],
                'status' => $videoData['status'], 'lifetime_views' => $videoData['lifetime_views'],
                'amount' => null,
            ];
        }
        $settlements = DB::table('bunny_billing_settlements')->where('tenant_id', $tenant->id)->orderByDesc('settled_at')->limit(50)->get();
        $overlap = DB::table('bunny_billing_settlements')->where('tenant_id', $tenant->id)->whereDate('date_from', '<=', $to)->whereDate('date_to', '>=', $from)->exists();

        return response()->json([
            'tenant' => ['id' => $tenant->id, 'name' => $tenant->name], 'period' => ['from' => $from, 'to' => $to],
            'summary' => [
                'views' => $sumViews, 'amount' => null, 'videos_on_page' => count($videos), 'videos_total' => $total,
                'watch_time_seconds' => array_sum(array_column($videos, 'watch_time_seconds')),
            ],
            'library_totals' => $libraryUsage,
            'videos' => $videos, 'page' => $page, 'per_page' => $perPage, 'pages' => (int) ceil($total / $perPage),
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

    private function audit(Request $request, string $event, string $entity, int $id, array $metadata): void
    {
        PlatformAuditLog::query()->create([
            'platform_admin_id' => $request->user()->platformAdmin?->id,
            'event_type' => $event, 'entity_type' => $entity, 'entity_id' => $id, 'action' => $event,
            'metadata' => $metadata, 'ip_address' => $request->ip(), 'user_agent' => substr((string) $request->userAgent(), 0, 1000),
        ]);
    }
}
