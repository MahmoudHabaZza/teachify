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
        $videoCounts = MediaAsset::query()->where('provider', 'bunny')->where('provider_service', 'stream')->where('type', 'video')
            ->whereNotNull('external_id')->selectRaw('tenant_id, count(*) as total')->groupBy('tenant_id')->pluck('total', 'tenant_id');
        $rates = DB::table('bunny_tenant_billing_rates')->get()->keyBy('tenant_id');

        return response()->json($tenants->map(fn ($tenant) => [
            'id' => $tenant->id, 'name' => $tenant->name, 'status' => $tenant->status,
            'videos' => (int) ($videoCounts[$tenant->id] ?? 0),
            'price_per_1000_views' => (float) ($rates[$tenant->id]->price_per_1000_views ?? 0),
            'currency' => $rates[$tenant->id]->currency ?? 'EGP',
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
        $query = MediaAsset::query()->where('tenant_id', $tenant->id)->where('provider', 'bunny')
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
            $sumViews += $views;
            $videos[] = [
                'asset_id' => $asset->id, 'video_id' => $guid,
                'title' => $asset->title ?: $asset->original_filename ?: $guid,
                'uploaded_at' => $asset->created_at?->toIso8601String(),
                'views' => $views,
            ];
        }
        $rate = DB::table('bunny_tenant_billing_rates')->where('tenant_id', $tenant->id)->first();
        $price = (float) ($rate->price_per_1000_views ?? 0);
        $amount = round($sumViews * $price / 1000, 6);
        $settlements = DB::table('bunny_billing_settlements')->where('tenant_id', $tenant->id)->orderByDesc('settled_at')->limit(50)->get();
        $overlap = DB::table('bunny_billing_settlements')->where('tenant_id', $tenant->id)->whereDate('date_from', '<=', $to)->whereDate('date_to', '>=', $from)->exists();

        return response()->json([
            'tenant' => ['id' => $tenant->id, 'name' => $tenant->name], 'period' => ['from' => $from, 'to' => $to],
            'rate' => ['price_per_1000_views' => $price, 'currency' => $rate->currency ?? 'EGP'],
            'summary' => ['views' => $sumViews, 'amount' => $amount, 'videos_on_page' => count($videos), 'videos_total' => $total],
            'videos' => $videos, 'page' => $page, 'per_page' => $perPage, 'pages' => (int) ceil($total / $perPage),
            'settlement_blocked' => $overlap, 'settlements' => $settlements,
        ]);
    }

    public function saveRate(Request $request, Tenant $tenant): JsonResponse
    {
        $data = $request->validate([
            'price_per_1000_views' => ['required', 'numeric', 'min:0', 'max:100000000'],
            'currency' => ['required', 'string', 'size:3', 'regex:/^[A-Z]{3}$/'],
        ]);
        DB::table('bunny_tenant_billing_rates')->updateOrInsert(['tenant_id' => $tenant->id], [
            'price_per_1000_views' => $data['price_per_1000_views'], 'currency' => $data['currency'],
            'updated_by' => $request->user()->id, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->audit($request, 'bunny_billing.rate_updated', 'tenant', $tenant->id, $data);
        return response()->json(['saved' => true]);
    }

    public function settle(Request $request, Tenant $tenant): JsonResponse
    {
        [$from, $to] = $this->period($request);
        $settings = $this->client->settings();
        $library = (string) $settings->library_id;
        $rate = DB::table('bunny_tenant_billing_rates')->where('tenant_id', $tenant->id)->first();
        if (! $rate || (float) $rate->price_per_1000_views <= 0) {
            throw ValidationException::withMessages(['rate' => 'حدد سعرًا أكبر من صفر لكل 1000 مشاهدة قبل التسوية.']);
        }
        $query = MediaAsset::query()->where('tenant_id', $tenant->id)->where('provider', 'bunny')
            ->where('provider_service', 'stream')->where('type', 'video')->whereNotNull('external_id')->orderBy('id');
        $assets = $query->get(['id', 'external_id', 'bunny_video_id', 'title', 'original_filename'])
            ->unique(fn ($asset) => (string) ($asset->bunny_video_id ?: $asset->external_id));
        $items = [];
        $totalViews = 0;
        foreach ($assets as $asset) {
            $guid = (string) ($asset->bunny_video_id ?: $asset->external_id);
            $stats = $this->client->streamRequest('GET', 'library/'.$library.'/statistics?'.http_build_query([
                'dateFrom' => Carbon::parse($from, 'UTC')->startOfDay()->toIso8601String(),
                'dateTo' => Carbon::parse($to, 'UTC')->endOfDay()->toIso8601String(), 'videoGuid' => $guid,
            ]), ['operation' => "billing_settlement_stats {$guid}", 'timeout' => 18]);
            $views = $this->sumViews(($stats['data'] ?? $stats)['viewsChart'] ?? []);
            if ($views < 1) continue;
            $totalViews += $views;
            $items[] = ['media_asset_id' => $asset->id, 'bunny_video_id' => $guid,
                'title' => $asset->title ?: $asset->original_filename ?: $guid, 'views' => $views,
                'amount' => round($views * (float) $rate->price_per_1000_views / 1000, 6)];
        }
        $settlement = DB::transaction(function () use ($request, $tenant, $from, $to, $totalViews, $rate, $library, $items) {
            Tenant::query()->whereKey($tenant->id)->lockForUpdate()->firstOrFail();
            $overlap = DB::table('bunny_billing_settlements')->where('tenant_id', $tenant->id)
                ->whereDate('date_from', '<=', $to)->whereDate('date_to', '>=', $from)->exists();
            if ($overlap) throw ValidationException::withMessages(['period' => 'توجد تسوية سابقة تتداخل مع هذه الفترة. اختر فترة غير مسوّاة.']);
            $id = DB::table('bunny_billing_settlements')->insertGetId([
                'tenant_id' => $tenant->id, 'date_from' => $from, 'date_to' => $to, 'views' => $totalViews,
                'price_per_1000_views' => $rate->price_per_1000_views,
                'amount' => round($totalViews * (float) $rate->price_per_1000_views / 1000, 6),
                'currency' => $rate->currency, 'library_id' => $library, 'settled_by' => $request->user()->id,
                'settled_at' => now(), 'created_at' => now(), 'updated_at' => now(),
            ]);
            foreach (array_chunk($items, 200) as $chunk) {
                DB::table('bunny_billing_settlement_items')->insert(array_map(fn ($item) => $item + [
                    'settlement_id' => $id, 'created_at' => now(), 'updated_at' => now(),
                ], $chunk));
            }
            return DB::table('bunny_billing_settlements')->where('id', $id)->first();
        });
        $this->audit($request, 'bunny_billing.settled', 'bunny_billing_settlement', $settlement->id, [
            'tenant_id' => $tenant->id, 'date_from' => $from, 'date_to' => $to, 'views' => $totalViews,
            'amount' => $settlement->amount, 'currency' => $settlement->currency,
        ]);
        return response()->json($settlement, 201);
    }

    public function deleteVideo(Request $request, Tenant $tenant, string $video): JsonResponse
    {
        $asset = MediaAsset::query()->where('tenant_id', $tenant->id)->where('provider', 'bunny')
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

    private function audit(Request $request, string $event, string $entity, int $id, array $metadata): void
    {
        PlatformAuditLog::query()->create([
            'platform_admin_id' => $request->user()->platformAdmin?->id,
            'event_type' => $event, 'entity_type' => $entity, 'entity_id' => $id, 'action' => $event,
            'metadata' => $metadata, 'ip_address' => $request->ip(), 'user_agent' => substr((string) $request->userAgent(), 0, 1000),
        ]);
    }
}
