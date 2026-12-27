<?php

namespace App\Http\Controllers\Api\Platform\BunnyCenter;

use App\Http\Controllers\Controller;
use App\Models\MediaAsset;
use App\Models\PlatformAuditLog;
use App\Models\PlatformBunnySetting;
use App\Models\Tenant;
use App\Models\TenantBunnySetting;
use App\Services\Bunny\BunnyService;
use App\Services\Bunny\DTO\BunnyPullZoneUsage;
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
    public function __construct(private readonly BunnyService $bunny, private readonly BunnyStreamService $stream) {}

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
        $settings = PlatformBunnySetting::active();
        abort_unless($settings && filled($settings->api_key) && filled($settings->library_id), 503, 'Bunny account billing credentials are not configured.');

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
        $settings = PlatformBunnySetting::active();
        abort_unless($settings && filled($settings->api_key), 503, 'Bunny account API credentials are not configured.');
        $tenantBunny = TenantBunnySetting::withoutGlobalScopes()->where('tenant_id', $tenant->id)->first();
        $dedicatedLibrary = $tenantBunny && $tenantBunny->enabled && filled($tenantBunny->library_id) && filled($tenantBunny->library_api_key);
        if (! $dedicatedLibrary) {
            abort_unless($settings->hasStreamCredentials(), 503, 'The tenant has no Bunny library and platform Bunny Stream credentials are incomplete.');
            $tenantBunny = new TenantBunnySetting([
                'tenant_id' => $tenant->id,
                'library_id' => (string) $settings->library_id,
                'library_api_key' => (string) $settings->stream_api_key,
                'stream_api_host' => config('billing.bunny.stream_host', 'video.bunnycdn.com'),
                'enabled' => true,
            ]);
        }
        $library = (string) $tenantBunny->library_id;
        $libraryResponse = $this->bunny->getLibrary($tenantBunny);
        abort_unless($libraryResponse->successful(), 502, 'Bunny could not return this tenant library details.');
        $libraryData = $libraryResponse->data ?? [];
        $pullZoneId = (int) ($libraryData['PullZoneId'] ?? 0);
        abort_unless($pullZoneId > 0, 502, 'Bunny did not return the tenant library Pull Zone ID.');
        $query = MediaAsset::withoutGlobalScope(\App\Models\Scopes\TenantScope::class)->where('tenant_id', $tenant->id)->where('provider', 'bunny')
            ->where('provider_service', 'stream')->where('type', 'video')->whereNotNull('external_id');
        $assetsByGuid = (clone $query)->get(['id', 'external_id', 'bunny_video_id', 'title', 'original_filename'])
            ->keyBy(fn ($asset) => strtolower((string) ($asset->bunny_video_id ?: $asset->external_id)));
        if ($dedicatedLibrary) {
            $videoListResponse = $this->bunny->listVideos($tenantBunny, $page, $perPage);
            abort_unless($videoListResponse->successful(), 502, 'Bunny could not return this tenant video list.');
            $videoList = $videoListResponse->data ?? [];
            $bunnyVideos = is_array($videoList['items'] ?? null) ? $videoList['items'] : [];
            $total = (int) ($videoList['totalItems'] ?? count($bunnyVideos));
        } else {
            $assets = (clone $query)->orderByDesc('id')->forPage($page, $perPage)->get(['id', 'external_id', 'bunny_video_id', 'title', 'original_filename']);
            $total = (clone $query)->count();
            $bunnyVideos = $assets->map(function ($asset) use ($tenantBunny): array {
                $guid = (string) ($asset->bunny_video_id ?: $asset->external_id);
                $response = $this->bunny->getVideo($tenantBunny, $guid);
                return ($response->data ?? []) + ['guid' => $guid, '_details_available' => $response->successful()];
            })->all();
        }
        $billingSummary = null;
        try {
            $response = $this->bunny->billingSummary();
            if ($response->successful()) $billingSummary = $response;
        } catch (\Throwable) {
            $billingSummary = null;
        }
        $zoneUsage = collect($billingSummary?->billingSummaryRows() ?? [])->first(fn ($row) => $row->pullZoneId === $pullZoneId);
        $libraryUsage = [
            'videos' => $dedicatedLibrary ? (int) ($libraryData['VideoCount'] ?? 0) : $total,
            'storage_bytes' => $dedicatedLibrary ? (int) ($libraryData['StorageUsage'] ?? 0) : null,
            'bandwidth_bytes' => $dedicatedLibrary && $zoneUsage ? (int) $zoneUsage->monthlyBandwidthUsedBytes : null,
            'encoded_bytes' => null,
        ];
        $delivery = $this->deliveryCosts($settings, $library, $pullZoneId, $from, $to);
        $tenantDeliveryBytes = $delivery['available']
            ? ($dedicatedLibrary ? $delivery['total_bytes'] : array_sum(array_intersect_key($delivery['bytes_by_video'], $assetsByGuid->mapWithKeys(fn ($asset, $guid) => [$guid => true])->all())))
            : null;
        $historicalDelivery = null;
        if (! $delivery['available']) {
            $historicalDelivery = $this->historicalPeriodDelivery($tenantBunny, $pullZoneId, $from, $to, $assetsByGuid, (bool) $dedicatedLibrary);
            if ($historicalDelivery['available']) {
                $tenantDeliveryBytes = $historicalDelivery['tenant_bytes'];
                $delivery = [
                    'available' => true, 'reason' => $historicalDelivery['reason'], 'tier' => $delivery['tier'],
                    'price_per_gb' => $historicalDelivery['price_per_gb'] ?? $delivery['price_per_gb'], 'measured_from' => $from.'T00:00:00Z',
                    'measured_to' => $to.'T23:59:59Z', 'library_monthly_traffic_bytes' => $delivery['library_monthly_traffic_bytes'],
                    'total_bytes' => $historicalDelivery['pull_zone_bytes'], 'bytes_by_video' => $historicalDelivery['bytes_by_video'],
                ];
            }
        }
        // /billing is the authoritative Bunny invoice source: it contains the exact
        // month-to-date charge (traffic + storage + VAT), the account balance, the
        // last top-up, and the true billable bandwidth used to compute the $/GB rate.
        $accountBillingResponse = null;
        try {
            $response = $this->bunny->accountBillingDetails();
            if ($response->successful()) $accountBillingResponse = $response;
        } catch (\Throwable) {
            $accountBillingResponse = null;
        }
        $accountBilling = $accountBillingResponse?->data ?? [];
        $monthCharges = (float) ($accountBilling['ThisMonthCharges'] ?? 0);
        $accountBalance = isset($accountBilling['Balance']) ? (float) $accountBilling['Balance'] : null;
        $vatRate = (float) ($accountBilling['VATRate'] ?? 0);
        $billableBandwidthBytes = (int) ($accountBilling['MonthlyBandwidthUsed'] ?? 0);
        $trafficCharges = 0.0;
        foreach (['EUTraffic', 'USTraffic', 'ASIATraffic', 'AFTraffic', 'SATraffic'] as $region) {
            $trafficCharges += (float) ($accountBilling['MonthlyCharges'.$region] ?? 0);
        }
        $storageCharges = (float) ($accountBilling['MonthlyChargesStorage'] ?? 0);
        $taxCharges = (float) ($accountBilling['MonthlyChargesTaxes'] ?? 0);
        $lastRecharge = null;
        foreach ($accountBilling['BillingRecords'] ?? [] as $record) {
            if (is_array($record) && (float) ($record['Amount'] ?? 0) > 0 && (int) ($record['Type'] ?? 0) === 2) {
                $lastRecharge = ['amount' => (float) $record['Amount'], 'timestamp' => $record['Timestamp'] ?? null, 'payer' => $record['Payer'] ?? null];
                break;
            }
        }

        // True billable $/GB comes from /billing (charge / MonthlyBandwidthUsed),
        // NOT from /billing/summary whose bandwidth figure includes non-billable egress.
        $deliveryPricePerGb = $billableBandwidthBytes > 0 && $trafficCharges > 0
            ? $trafficCharges / $billableBandwidthBytes * 1_000_000_000
            : $delivery['price_per_gb'];
        $tenantDeliveryAmount = $tenantDeliveryBytes === null || $deliveryPricePerGb === null
            ? null
            : $tenantDeliveryBytes / 1_000_000_000 * $deliveryPricePerGb;
        $monthStart = now('UTC')->startOfMonth()->toDateString();
        $today = now('UTC')->toDateString();

        // When only one tenant has active Bunny Stream assets (or the library is dedicated),
        // the entire Bunny account bill belongs to that tenant with exact attribution.
        // Only videos that still exist in the Bunny library count as active; stale local
        // records for deleted videos must not dilute exact attribution to the real owner.
        $liveGuids = [];
        try {
            $liveList = $this->bunny->listVideos($tenantBunny, 1, 1000);
            if ($liveList->successful()) {
                $liveGuids = array_values(array_filter(array_map(
                    fn ($item) => strtolower((string) ($item['guid'] ?? '')),
                    is_array($liveList->data['items'] ?? null) ? $liveList->data['items'] : []
                )));
            }
        } catch (\Throwable) {
            $liveGuids = [];
        }
        $activeBunnyTenantIds = MediaAsset::withoutGlobalScope(\App\Models\Scopes\TenantScope::class)
            ->where('provider', 'bunny')->where('provider_service', 'stream')->where('type', 'video')->whereNotNull('external_id')
            ->get(['tenant_id', 'external_id', 'bunny_video_id'])
            ->filter(fn ($asset) => in_array(strtolower((string) ($asset->bunny_video_id ?: $asset->external_id)), $liveGuids, true))
            ->pluck('tenant_id')->unique()->values()->all();
        $singleTenantAccount = $dedicatedLibrary || ($liveGuids !== [] && $activeBunnyTenantIds === [$tenant->id]);
        $tenantAccountShare = $singleTenantAccount ? 1.0 : (
            $historicalDelivery && $historicalDelivery['available'] && $historicalDelivery['pull_zone_bytes'] > 0
                ? max(0.0, min(1.0, (float) $historicalDelivery['tenant_bytes'] / (float) $historicalDelivery['pull_zone_bytes']))
                : 0.0
        );

        $exactSelectedPeriodAmount = $dedicatedLibrary ? $this->exactPeriodAmount($tenant, $pullZoneId, $from, $to, $zoneUsage) : null;
        $exactSelectedPeriod = $exactSelectedPeriodAmount !== null;

        // Exact full month-to-date charge from Bunny /billing, split into traffic / storage / VAT.
        $accountPeriodAmount = null;
        $accountPeriodExact = false;
        $accountPeriodBasis = null;
        $accountStartDate = null;
        foreach ($accountBilling['BillingRecords'] ?? [] as $record) {
            if (is_array($record) && ! empty($record['Timestamp'])) {
                $date = substr((string) $record['Timestamp'], 0, 10);
                if ($accountStartDate === null || $date < $accountStartDate) $accountStartDate = $date;
            }
        }
        $exactWindowFrom = $accountStartDate !== null && $accountStartDate > $monthStart ? $accountStartDate : $monthStart;
        $exactWindowTo = $today;
        $exactWindow = null;
        // /billing is month-to-date and Bunny's BillingRecords show when this account
        // was first funded. Any selected period that covers that entire exact window
        // (including long periods starting months earlier) contains every Bunny charge
        // on the account, so the exact invoice applies without using 3-day raw logs.
        if ($accountBillingResponse && $accountStartDate !== null && $to < $accountStartDate) {
            $accountPeriodAmount = '0';
            $accountPeriodExact = true;
            $accountPeriodBasis = 'No Bunny charges before the account funding date '.$accountStartDate;
        } elseif ($accountBillingResponse && $to >= $monthStart && $from <= $today) {
            if ($to === $today && $from <= $exactWindowFrom) {
                $accountPeriodAmount = $monthCharges * $tenantAccountShare;
                $accountPeriodExact = $singleTenantAccount;
                $exactWindow = ['from' => $exactWindowFrom, 'to' => $exactWindowTo];
                $accountPeriodBasis = $singleTenantAccount
                    ? 'Exact Bunny Core /billing ThisMonthCharges (traffic + storage + VAT) for '.$exactWindowFrom.' — '.$exactWindowTo.'; all account charges fall inside the selected period'
                    : 'Exact Bunny Core /billing ThisMonthCharges (traffic + storage + VAT) for '.$exactWindowFrom.' — '.$exactWindowTo.' allocated by tenant view share';
            } else {
                $daysInMonth = Carbon::parse($monthStart, 'UTC')->daysInMonth;
                $monthDaysElapsed = Carbon::parse($monthStart, 'UTC')->diffInDays(Carbon::parse($today, 'UTC')) + 1;
                $rangeDays = Carbon::parse($from, 'UTC')->diffInDays(Carbon::parse($to, 'UTC')) + 1;
                $periodBandwidthRatio = $billableBandwidthBytes > 0 && $historicalDelivery && ($historicalDelivery['pull_zone_bytes'] ?? null) !== null
                    ? max(0.0, min(1.0, (float) $historicalDelivery['pull_zone_bytes'] / (float) $billableBandwidthBytes))
                    : min(1.0, $rangeDays / max(1, $monthDaysElapsed));
                $periodStorageRatio = min(1.0, $rangeDays / max(1, $monthDaysElapsed));
                $baseAmount = ($trafficCharges * $periodBandwidthRatio + $storageCharges * $periodStorageRatio);
                $periodTax = $vatRate > 0 ? $baseAmount * ($vatRate / 100) : $taxCharges * min(1.0, $rangeDays / max(1, $monthDaysElapsed));
                $accountPeriodAmount = ($baseAmount + $periodTax) * $tenantAccountShare;
                $accountPeriodExact = false;
                $accountPeriodBasis = 'Derived from exact Bunny Core /billing month-to-date traffic and storage charges using Bunny bandwidth statistics for the selected period and applying Bunny VAT';
            }
        }

        $selectedPeriodAmount = $exactSelectedPeriodAmount
            ?? $accountPeriodAmount
            ?? ($delivery['available'] && $tenantDeliveryAmount !== null ? number_format($tenantDeliveryAmount, 8, '.', '') : null);
        $videos = [];
        $sumViews = 0;
        $sumWatchTime = 0.0;
        $statisticsAvailableCount = 0;
        foreach ($bunnyVideos as $video) {
            if (! is_array($video) || ! is_string($video['guid'] ?? null) || $video['guid'] === '') continue;
            $guid = $video['guid'];
            $asset = $assetsByGuid->get(strtolower($guid));
            $stats = Cache::remember('bunny-billing:v3:'.sha1($library.'|'.$guid.'|'.$from.'|'.$to), 120, function () use ($tenantBunny, $guid, $from, $to) {
                $response = $this->bunny->videoStatistics(
                    $tenantBunny,
                    $guid,
                    Carbon::parse($from, 'UTC')->startOfDay()->toIso8601String(),
                    Carbon::parse($to, 'UTC')->endOfDay()->toIso8601String(),
                );
                return ['data' => $response->data ?? [], '_resource_found' => $response->successful()];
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
            $videos[] = [
                'asset_id' => $asset?->id, 'video_id' => $guid,
                'title' => $video['title'] ?? $asset?->title ?? $asset?->original_filename ?? $guid,
                'uploaded_at' => $video['dateUploaded'] ?? null,
                'views' => $views, 'watch_time_seconds' => $watchTime,
                'storage_bytes' => (int) ($video['storageSize'] ?? 0), 'duration_seconds' => (float) ($video['length'] ?? 0),
                'status' => $video['status'] ?? null, 'lifetime_views' => (int) ($video['views'] ?? 0),
                'statistics_available' => $statisticsAvailable,
                'details_available' => $video['_details_available'] ?? true,
                'uploaded_at_source' => filled($video['dateUploaded'] ?? null) ? 'bunny' : 'unavailable',
                'delivery_bytes' => (int) ($delivery['bytes_by_video'][strtolower($guid)] ?? 0),
                'delivery_amount_usd' => $delivery['available'] && $deliveryPricePerGb !== null
                    ? round(((int) ($delivery['bytes_by_video'][strtolower($guid)] ?? 0)) / 1_000_000_000 * $deliveryPricePerGb, 8)
                    : null,
            ];
        }
        $settlements = DB::table('bunny_billing_settlements')->where('tenant_id', $tenant->id)->orderByDesc('settled_at')->limit(50)->get();
        $overlap = DB::table('bunny_billing_settlements')->where('tenant_id', $tenant->id)->whereDate('date_from', '<=', $to)->whereDate('date_to', '>=', $from)->exists();

        return response()->json([
            'tenant' => ['id' => $tenant->id, 'name' => $tenant->name], 'period' => ['from' => $from, 'to' => $to],
            'generated_at' => now('UTC')->toIso8601String(),
            'billing' => [
                'pull_zone_id' => $pullZoneId,
                'month_to_date_amount' => $accountBillingResponse ? number_format($monthCharges * $tenantAccountShare, 8, '.', '') : $zoneUsage?->monthlyUsage,
                'month_to_date_bandwidth_bytes' => $accountBillingResponse ? $billableBandwidthBytes : $zoneUsage?->monthlyBandwidthUsedBytes,
                'account_balance' => $accountBalance !== null ? number_format($accountBalance, 8, '.', '') : null,
                'last_recharge' => $lastRecharge,
                'charges_breakdown' => [
                    'traffic' => number_format($trafficCharges * $tenantAccountShare, 8, '.', ''),
                    'storage' => number_format($storageCharges * $tenantAccountShare, 8, '.', ''),
                    'taxes' => number_format($taxCharges * $tenantAccountShare, 8, '.', ''),
                    'vat_rate_percent' => $vatRate,
                ],
                'single_tenant_account' => $singleTenantAccount,
                'month_from' => $monthStart,
                'month_to' => $today,
                'exact_window' => $exactWindow,
                'source' => $accountBillingResponse
                    ? ($singleTenantAccount
                        ? 'Exact Bunny Core API /billing ThisMonthCharges (traffic + storage + VAT); all active Bunny Stream assets belong to this tenant.'
                        : 'Exact Bunny Core API /billing ThisMonthCharges (traffic + storage + VAT) allocated to this tenant by usage share.')
                    : ($dedicatedLibrary
                        ? 'Bunny Core API /billing/summary MonthlyUsage for the tenant Pull Zone'
                        : 'Shared Bunny Pull Zone; exact charge cannot be assigned to one tenant.'),
                'dedicated_library' => (bool) $dedicatedLibrary,
            ],
            'summary' => [
                'scope' => 'current_page',
                'views' => $sumViews, 'amount' => $selectedPeriodAmount,
                'amount_data_quality' => ($exactSelectedPeriod || $accountPeriodExact) ? 'exact' : ($selectedPeriodAmount !== null ? 'estimated' : null),
                'amount_basis' => $exactSelectedPeriod
                    ? 'Bunny Billing Summary MonthlyUsage deltas'
                    : ($accountPeriodBasis
                        ?? ($delivery['available'] && $tenantDeliveryAmount !== null
                            ? ($historicalDelivery
                                ? ($dedicatedLibrary ? 'Bunny historical Pull Zone bandwidth × exact billable $/GB rate' : 'Historical Pull Zone bytes × tenant video view share × exact billable $/GB rate')
                                : ($dedicatedLibrary ? 'Bunny CDN bytesSent × exact billable $/GB rate' : 'Tenant video CDN bytes × exact billable $/GB rate'))
                            : null)),
                'delivery_bytes' => $delivery['available'] ? $tenantDeliveryBytes : null,
                'amount_currency' => 'USD', 'videos_on_page' => count($videos), 'videos_total' => $total,
                'statistics_available_videos' => $statisticsAvailableCount,
                'watch_time_seconds' => $sumWatchTime,
            ],
            'library_totals' => $libraryUsage,
            'delivery_billing' => [
                'available' => $delivery['available'],
                'reason' => $singleTenantAccount
                    ? 'All active Bunny Stream videos belong to this tenant; exact Bunny Core /billing charges and $/GB rate apply.'
                    : $delivery['reason'],
                'tier' => $delivery['tier'],
                'price_per_gb' => $deliveryPricePerGb,
                'measured_from' => $delivery['measured_from'] ?? $exactWindow['from'] ?? null,
                'measured_to' => $delivery['measured_to'] ?? $exactWindow['to'] ?? null,
                'library_monthly_traffic_bytes' => $delivery['library_monthly_traffic_bytes'] ?? ($exactWindow && $singleTenantAccount ? $billableBandwidthBytes : null),
                'source' => $singleTenantAccount
                    ? ($exactWindow
                        ? 'Exact Bunny Core /billing billable bandwidth and $/GB rate for '.$exactWindow['from'].' — '.$exactWindow['to']
                        : 'Exact Bunny Core /billing billable bandwidth and $/GB rate for the selected period')
                    : ($historicalDelivery && $historicalDelivery['available']
                        ? ($dedicatedLibrary ? 'Bunny Core API Pull Zone TotalBandwidthUsed for the selected period' : 'Bunny Pull Zone bandwidth allocated by tenant video view share')
                        : 'Bunny CDN request logs (bytesSent)'),
            ],
            'videos' => $videos, 'page' => $page, 'per_page' => $perPage, 'pages' => (int) ceil($total / $perPage),
            'settlement_blocked' => true, 'settlements' => $settlements,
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
     * Bunny retains raw CDN logs for three days, but its statistics APIs expose
     * historical Pull Zone bandwidth and Stream views. The shared-library
     * tenant figure is explicitly estimated by its share of library views.
     *
     * @return array{available:bool,reason:?string,pull_zone_bytes:?int,tenant_bytes:?int,bytes_by_video:array<string,int>,price_per_gb:?float}
     */
    private function historicalPeriodDelivery(TenantBunnySetting $setting, int $pullZoneId, string $from, string $to, $assetsByGuid, bool $dedicated): array
    {
        $empty = ['available' => false, 'reason' => null, 'pull_zone_bytes' => null, 'tenant_bytes' => null, 'bytes_by_video' => [], 'price_per_gb' => null];
        try {
            $fromUtc = Carbon::parse($from, 'UTC')->startOfDay()->toIso8601String();
            $toUtc = Carbon::parse($to, 'UTC')->endOfDay()->toIso8601String();
            $zone = $this->bunny->pullZoneStatistics($pullZoneId, $fromUtc, $toUtc);
            if (! $zone->successful()) return $empty;
            $pullZoneBytes = (int) ($zone->data['TotalBandwidthUsed'] ?? $this->sumChart($zone->data['BandwidthUsedChart'] ?? [], ['bandwidth', 'value', 'total']));
            if ($pullZoneBytes < 0) return $empty;

            $libraryDetails = $this->bunny->getLibrary($setting);
            $libraryDetailsData = $libraryDetails->successful() ? ($libraryDetails->data ?? []) : [];
            $pricePerGb = (int) ($libraryDetailsData['PullZoneType'] ?? -1) === 1 ? 0.005 : null;

            $library = $this->bunny->libraryStatistics($setting, $fromUtc, $toUtc);
            $libraryViews = $library->successful() ? $this->sumViews($library->data['viewsChart'] ?? []) : null;

            if ($dedicated) {
                $bytesByVideo = [];
                if (is_int($libraryViews) && $libraryViews > 0) {
                    foreach ($assetsByGuid as $guid => $asset) {
                        $guid = strtolower((string) ($asset->bunny_video_id ?: $asset->external_id ?: $guid));
                        if ($guid === '') continue;
                        $views = $this->cachedVideoViews($setting, $guid, $from, $to, $fromUtc, $toUtc);
                        if ($views === null) continue;
                        $bytesByVideo[$guid] = (int) floor($pullZoneBytes * $views / max(1, $libraryViews));
                    }
                }
                return [
                    'available' => true,
                    'reason' => 'Historical Pull Zone bandwidth from Bunny Core statistics for the selected period.',
                    'pull_zone_bytes' => $pullZoneBytes,
                    'tenant_bytes' => $pullZoneBytes,
                    'bytes_by_video' => $bytesByVideo,
                    'price_per_gb' => $pricePerGb,
                ];
            }

            if ($libraryViews === null) {
                return ['available' => true, 'reason' => 'Historical Pull Zone bandwidth is available, but library view statistics could not be read for per-video allocation in this period.', 'pull_zone_bytes' => $pullZoneBytes, 'tenant_bytes' => null, 'bytes_by_video' => [], 'price_per_gb' => $pricePerGb];
            }
            if ($libraryViews <= 0) {
                return ['available' => true, 'reason' => 'No library views were recorded in this period; tenant bandwidth allocation is zero.', 'pull_zone_bytes' => $pullZoneBytes, 'tenant_bytes' => 0, 'bytes_by_video' => [], 'price_per_gb' => $pricePerGb];
            }

            $videoViews = [];
            $partial = false;
            foreach ($assetsByGuid as $guid => $asset) {
                $guid = strtolower((string) ($asset->bunny_video_id ?: $asset->external_id ?: $guid));
                if ($guid === '') continue;
                $views = $this->cachedVideoViews($setting, $guid, $from, $to, $fromUtc, $toUtc);
                if ($views === null) { $partial = true; continue; }
                $videoViews[$guid] = $views;
            }

            $tenantViews = array_sum($videoViews);
            $safeLibraryViews = max(1, $libraryViews);
            $tenantBytes = (int) floor($pullZoneBytes * min($tenantViews, $safeLibraryViews) / $safeLibraryViews);
            $bytesByVideo = [];
            foreach ($videoViews as $guid => $views) {
                $bytesByVideo[$guid] = (int) floor($pullZoneBytes * $views / $safeLibraryViews);
            }

            $reason = 'Estimated from this tenant’s share of Bunny Stream video views; shared Pull Zone bandwidth is not directly attributable by tenant.';
            if ($partial) $reason .= ' Some per-video statistics were unavailable, so the allocation is partial.';

            return [
                'available' => true,
                'reason' => $reason,
                'pull_zone_bytes' => $pullZoneBytes,
                'tenant_bytes' => $tenantBytes,
                'bytes_by_video' => $bytesByVideo,
                'price_per_gb' => $pricePerGb,
            ];
        } catch (\Throwable $exception) {
            report($exception);
            return $empty;
        }
    }

    private function exactPeriodAmount(Tenant $tenant, int $pullZoneId, string $from, string $to, ?BunnyPullZoneUsage $liveCurrentMonthUsage): ?string
    {
        $rangeStart = Carbon::parse($from, 'UTC');
        $rangeEnd = Carbon::parse($to, 'UTC');
        $monthCursor = $rangeStart->copy()->startOfMonth();
        $lastMonth = $rangeEnd->copy()->startOfMonth();
        $total = '0.00000000';
        $today = now('UTC')->toDateString();

        $snapshotValue = function (string $date) use ($tenant, $pullZoneId): ?string {
            $row = DB::table('usage_snapshots')->where('tenant_id', $tenant->id)
                ->whereDate('usage_date', $date)->where('metric', 'bunny_monthly_usage_amount')
                ->where('subject_type', 'pull_zone')->where('subject_id', (string) $pullZoneId)
                ->where('data_quality', 'exact')->orderByDesc('observed_at')->first(['value']);
            return $row ? (string) $row->value : null;
        };

        while ($monthCursor->lessThanOrEqualTo($lastMonth)) {
            $monthStart = $monthCursor->copy()->startOfMonth();
            $monthEnd = $monthCursor->copy()->endOfMonth();
            $segmentStart = $rangeStart->greaterThan($monthStart) ? $rangeStart->copy() : $monthStart;
            $segmentEnd = $rangeEnd->lessThan($monthEnd) ? $rangeEnd->copy() : $monthEnd;
            $baseline = $segmentStart->isSameDay($monthStart)
                ? '0.00000000'
                : $snapshotValue($segmentStart->copy()->subDay()->toDateString());
            $isLiveToday = $segmentEnd->toDateString() === $today && $segmentEnd->isSameMonth(now('UTC'));
            $ending = $isLiveToday && $liveCurrentMonthUsage !== null
                ? (string) $liveCurrentMonthUsage->monthlyUsage
                : $snapshotValue($segmentEnd->toDateString());

            if ($baseline === null || $ending === null || bccomp($ending, $baseline, 8) < 0) return null;
            $total = bcadd($total, bcsub($ending, $baseline, 8), 8);
            $monthCursor->addMonth();
        }

        return $total;
    }

    /**
     * Stream statistics report views and watch time, not billed delivery bytes.
     * Bunny's CDN log API exposes bytes actually sent and the video GUID in each
     * request path, but retains only a rolling three-day window.
     *
     * @return array{available: bool, reason: ?string, tier: ?string, price_per_gb: ?float, measured_from: ?string, measured_to: ?string, library_monthly_traffic_bytes: ?int, total_bytes: ?int, bytes_by_video: array<string, int>}
     */
    private function deliveryCosts(PlatformBunnySetting $settings, string $libraryId, int $pullZoneId, string $from, string $to): array
    {
        $empty = [
            'available' => false, 'reason' => 'Bunny delivery logs are unavailable for this period.',
            'tier' => null, 'price_per_gb' => null, 'measured_from' => null, 'measured_to' => null,
            'library_monthly_traffic_bytes' => null, 'total_bytes' => null, 'bytes_by_video' => [],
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
            $empty['reason'] = 'Raw CDN logs are only kept for about 3 days by Bunny. Historical totals are loaded from Bunny statistics when available.';
            return $empty;
        }

        $cacheKey = 'bunny-billing:delivery:v2:'.sha1($libraryId.'|'.$pullZoneId.'|'.$measuredFrom->toIso8601String().'|'.$measuredTo->toIso8601String());
        try {
            $result = Cache::remember($cacheKey, 60, function () use ($settings, $libraryId, $pullZoneId, $measuredFrom, $measuredTo) {
                $libraryResponse = Http::withHeader('AccessKey', (string) $settings->api_key)
                    ->timeout(15)->get('https://api.bunny.net/videolibrary/'.urlencode($libraryId));
                if (! $libraryResponse->successful()) {
                    throw new \RuntimeException('Bunny Core API could not return the video library billing settings.');
                }
                $library = $libraryResponse->json();
                if ((int) ($library['PullZoneId'] ?? 0) !== $pullZoneId) {
                    throw new \RuntimeException('Bunny did not return a Pull Zone for this Stream library.');
                }

                $bytesByVideo = [];
                $totalBytes = 0;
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
                        $bytesSent = max(0, (int) ($row['bytesSent'] ?? 0));
                        $totalBytes += $bytesSent;
                        $path = (string) ($row['path'] ?? '');
                        if (preg_match('~(?:^|/)([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})(?:/|$)~i', $path, $match)) {
                            $guid = strtolower($match[1]);
                            $bytesByVideo[$guid] = ($bytesByVideo[$guid] ?? 0) + $bytesSent;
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
                    'bytes_by_video' => $bytesByVideo, 'total_bytes' => $totalBytes, 'tier' => $tier, 'price_per_gb' => $pricePerGb,
                    'library_monthly_traffic_bytes' => $monthlyTraffic,
                ];
            });

            if ($result['price_per_gb'] === null) {
                $reason = match ($result['tier'] ?? null) {
                    'standard' => 'This library uses Standard delivery. Bunny prices vary by viewer region; regional log pricing is required before a reliable total can be shown.',
                    'volume' => 'The library monthly Volume usage is above the published price tiers. Contact Bunny for the applicable rate.',
                    default => 'Bunny returned an unrecognized Pull Zone pricing type. No cost estimate was calculated.',
                };
                return [
                    'available' => true, 'reason' => $reason, 'tier' => $result['tier'] ?? null, 'price_per_gb' => null,
                    'measured_from' => $measuredFrom->toIso8601String(), 'measured_to' => $measuredTo->toIso8601String(),
                    'library_monthly_traffic_bytes' => $result['library_monthly_traffic_bytes'] ?? null,
                    'total_bytes' => $result['total_bytes'], 'bytes_by_video' => $result['bytes_by_video'],
                ];
            }

            return [
                'available' => true, 'reason' => null, 'tier' => $result['tier'], 'price_per_gb' => $result['price_per_gb'],
                'measured_from' => $measuredFrom->toIso8601String(), 'measured_to' => $measuredTo->toIso8601String(),
                'library_monthly_traffic_bytes' => $result['library_monthly_traffic_bytes'], 'total_bytes' => $result['total_bytes'], 'bytes_by_video' => $result['bytes_by_video'],
            ];
        } catch (\Throwable $exception) {
            report($exception);
            $empty['reason'] = 'Bunny could not provide complete delivery logs for this period. No charge was estimated.';
            return $empty;
        }
    }

    private function cachedVideoViews(TenantBunnySetting $setting, string $guid, string $from, string $to, string $fromUtc, string $toUtc): ?int
    {
        try {
            return Cache::remember('bunny-period-video-views:v2:'.sha1($setting->library_id.'|'.$guid.'|'.$from.'|'.$to), 1800, function () use ($setting, $guid, $fromUtc, $toUtc): ?int {
                $response = $this->bunny->videoStatistics($setting, $guid, $fromUtc, $toUtc);
                return $response->successful() ? $this->sumViews($response->data['viewsChart'] ?? []) : null;
            });
        } catch (\Throwable $exception) {
            Log::channel('bunny')->warning('Bunny historical video statistics unavailable.', ['video_id' => $guid, 'from' => $from, 'to' => $to, 'error' => $exception->getMessage()]);
            return null;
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
                $response = Http::withHeaders(['AccessKey' => PlatformBunnySetting::active()->api_key, 'Accept' => 'application/json'])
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
