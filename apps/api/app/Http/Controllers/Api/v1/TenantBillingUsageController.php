<?php

namespace App\Http\Controllers\Api\v1;

use App\Http\Controllers\Controller;
use App\Models\Tenant;
use App\Models\UsageSnapshot;
use App\Services\Billing\BillingMethodSettingsService;
use App\Services\Billing\BillingPdfService;
use App\Services\Billing\BillingRuntimeSettingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\URL;
use Symfony\Component\HttpFoundation\StreamedResponse;

class TenantBillingUsageController extends Controller
{
    public function index(Request $request, BillingMethodSettingsService $methods, BillingRuntimeSettingService $settings): JsonResponse
    {
        $tenant = currentTenant();
        abort_unless($this->isTenantAdmin($request, $tenant), 403);
        $range = $this->range($request);
        $wallet = DB::table('billing_wallets')->where('tenant_id', $tenant->id)->first();
        $startMonth = now('UTC')->startOfMonth();
        $chargingMode = $settings->mode($tenant->id);
        $monthSpendQuality = $chargingMode === 'shadow' ? 'estimated' : 'exact';
        if ($chargingMode === 'shadow') {
            $monthSpend = UsageSnapshot::query()->where('metric', 'cost_preview')->where('usage_date', '>=', $startMonth->toDateString())
                ->selectRaw('COALESCE(SUM(value),0) AS total')->value('total') ?: '0.00';
        } else {
            $monthSpend = DB::table('billing_wallet_transactions')->where('tenant_id', $tenant->id)->where('created_at', '>=', $startMonth)
                ->whereIn('type', ['usage_charge'])->selectRaw('COALESCE(SUM(ABS(amount)),0) AS total')->value('total') ?: '0.00';
        }
        $underReview = DB::table('charge_previews')->where('tenant_id', $tenant->id)->where('billing_period', now('UTC')->format('Y-m'))->where('status', 'held')->sum('amount');
        $rows = UsageSnapshot::query()->whereBetween('usage_date', [$range['from'], $range['to']])->whereIn('metric', ['storage', 'views', 'watch_time', 'bandwidth_statistics', 'bandwidth_estimated', 'bandwidth_unallocated', 'cost_preview'])->orderBy('usage_date')->get();
        $series = $this->series($rows);
        $latestStorage = UsageSnapshot::query()->where('metric', 'storage')->where('subject_type', 'library')->where('subject_id', 'library')->orderByDesc('usage_date')->first();
        $viewTotal = $this->sumValues($rows->where('metric', 'views')->where('subject_type', 'library'), 0);
        $watchTotal = $this->sumValues($rows->where('metric', 'watch_time')->where('subject_type', 'library'), 0);
        $averageDailyCost = $this->averageCost($series['daily'] ?? []);
        $daysRemaining = $wallet && bccomp($monthSpend, '0', 2) > 0
            ? bcdiv(bcmul((string) $wallet->balance, (string) max(1, now('UTC')->day), 8), (string) $monthSpend, 2)
            : null;
        $tenantSetting = DB::table('tenant_bunny_settings')->where('tenant_id', $tenant->id)->first();
        $previews = DB::table('charge_previews')->where('tenant_id', $tenant->id)->where('billing_period', now('UTC')->format('Y-m'))->orderBy('metric')->get();
        $receipts = DB::table('billing_credit_receipts')->where('tenant_id', $tenant->id)->orderByDesc('issued_at')->limit(20)->get();
        $transactionRows = DB::table('billing_wallet_transactions as t')->leftJoin('billing_credit_receipts as r', 'r.wallet_transaction_id', '=', 't.id')
            ->where('t.tenant_id', $tenant->id)->orderByDesc('t.created_at')->limit(20)
            ->get(['t.id','t.type','t.amount','t.balance_after','t.currency','t.reference','t.reason','t.created_at','t.meta','r.id as receipt_id','r.receipt_number']);
        $transactions = $transactionRows->map(function ($row) use ($request): array {
            $data = (array) $row;
            $data['meta'] = json_decode((string) $row->meta, true) ?: [];
            $data['receipt_url'] = $row->receipt_id ? URL::temporarySignedRoute('billing.receipt', now()->addMinutes(10), ['receipt' => $row->receipt_id, 'locale' => $request->query('locale') === 'en' ? 'en' : 'ar']) : null;
            $data['statement_url'] = $row->type === 'usage_charge' && ! empty($data['meta']['billing_period'])
                ? '/api/v1/teacher/billing/statements/'.$data['meta']['billing_period'] : null;
            return $data;
        });
        $invoices = DB::table('billing_invoices')->where('tenant_id', $tenant->id)->orderByDesc('billing_period')->limit(24)->get()->map(function ($invoice): array {
            $item = (array) $invoice;
            $item['statement_url'] = '/api/v1/teacher/billing/statements/'.$invoice->billing_period;
            $item['pdf_url'] = '/api/v1/teacher/billing/topups/invoices/'.$invoice->id.'?locale=ar';
            return $item;
        });
        $postpaid = DB::table('billing_postpaid_settings')->where('tenant_id', $tenant->id)->first();
        $outstanding = DB::table('billing_invoices')->where('tenant_id', $tenant->id)->whereIn('status', ['open','partial','overdue'])->selectRaw('COALESCE(SUM(total-paid_amount),0) AS total')->value('total') ?: '0.00';
        $walletPolicy = data_get($tenant->settings_json, 'billing', []);
        $lowBalanceThreshold = (string) ($walletPolicy['low_balance_threshold'] ?? '0.00');
        $walletBalance = (string) ($wallet->balance ?? '0.00');
        return response()->json([
            'wallet' => ['balance' => bcadd((string) ($wallet->balance ?? '0.00'), '0', 2), 'currency' => $wallet->currency ?? $tenant->currency ?? 'EGP'],
            'wallet_policy' => [
                'low_balance_threshold' => $lowBalanceThreshold,
                'low_balance' => bccomp($lowBalanceThreshold, '0', 2) > 0 && bccomp($walletBalance, $lowBalanceThreshold, 2) <= 0,
                'zero_balance_policy' => $walletPolicy['zero_balance_policy'] ?? 'warn_only',
                'zero_balance_grace_days' => (int) ($walletPolicy['zero_balance_grace_days'] ?? 0),
                'zero_balance_grace_restriction' => $walletPolicy['zero_balance_grace_restriction'] ?? null,
                'zero_balance_since' => $walletPolicy['zero_balance_since'] ?? null,
                'overdue_restriction' => $walletPolicy['overdue_restriction'] ?? null,
                'alerts' => DB::table('billing_alerts')->where('tenant_id', $tenant->id)->whereNull('resolved_at')->whereIn('alert_type', ['wallet_low_balance','postpaid_invoice_overdue'])->orderByDesc('last_raised_at')->limit(10)->get(),
            ],
            'charging_mode' => $chargingMode,
            'storage_pricing_mode' => app(\App\Services\Billing\BillingStoragePricingService::class)->mode($tenant->id),
            'stats' => [
                'month_spend' => (string) $monthSpend,
                'month_spend_quality' => $monthSpendQuality,
                'under_review' => (string) ($underReview ?: '0.00'),
                'storage' => (string) ($latestStorage?->value ?? '0'), 'storage_quality' => $latestStorage?->data_quality,
                'views' => (string) (int) $viewTotal, 'views_quality' => $this->quality($rows->where('metric', 'views')),
                'watch_time_seconds' => (string) (int) $watchTotal, 'watch_time_quality' => $this->quality($rows->where('metric', 'watch_time')),
                'average_daily_cost' => $averageDailyCost, 'average_daily_cost_quality' => 'estimated',
                'estimated_days_remaining' => $daysRemaining, 'estimated_days_remaining_quality' => 'estimated',
            ],
            'charts' => $series,
            'previews' => $previews,
            'transactions' => $transactions,
            'invoices' => $invoices,
            'receipts' => $receipts->map(fn ($receipt) => ['id' => $receipt->id, 'number' => $receipt->receipt_number, 'method' => $receipt->method, 'url' => URL::temporarySignedRoute('billing.receipt', now()->addMinutes(10), ['receipt' => $receipt->id])]),
            'postpaid' => ['trusted' => (bool) ($postpaid->trusted ?? false), 'credit_limit' => (string) ($postpaid->credit_limit ?? '0.00'), 'grace_days' => (int) ($postpaid->grace_days ?? 0), 'outstanding' => (string) $outstanding, 'restriction' => data_get($tenant->settings_json, 'billing.overdue_restriction')],
            'freshness' => ['last_synced_at' => $tenantSetting?->last_synced_at, 'status' => $tenantSetting?->last_sync_status, 'quality' => $tenantSetting?->last_synced_at && now('UTC')->diffInMinutes($tenantSetting->last_synced_at) <= (int) config('billing.freshness_minutes', 180) ? 'fresh' : 'stale', 'basis' => 'UTC'],
            'methods' => collect(['manual','voucher','package','postpaid','gateway'])->map(fn ($method) => ['method' => $method, 'enabled' => $methods->enabled($method, $tenant->id)]),
            'range' => $range,
        ]);
    }

    public function videos(Request $request): JsonResponse|StreamedResponse
    {
        $tenant = currentTenant();
        abort_unless($this->isTenantAdmin($request, $tenant), 403);
        $range = $this->range($request);
        $page = max(1, (int) $request->query('page', 1));
        $perPage = min(100, max(10, (int) $request->query('per_page', 25)));
        $latest = DB::table('bunny_raw_snapshots')->where('tenant_id', $tenant->id)->where('scope', 'video_list')->orderByDesc('fetched_at')->first();
        $videos = collect($latest?->payload ? json_decode($latest->payload, true) : [])->get('items', []);
        $query = trim((string) $request->query('q', ''));
        $statusFilter = trim((string) $request->query('status', ''));
        $sortBy = (string) $request->query('sort', 'uploaded_at');
        abort_unless(in_array($sortBy, ['title','views','cost','uploaded_at','file_size_bytes'], true), 422);
        $sortDirection = $request->query('direction', 'desc') === 'asc' ? 'asc' : 'desc';
        $rows = UsageSnapshot::query()->whereBetween('usage_date', [$range['from'], $range['to']])->whereIn('metric', ['views','watch_time','bandwidth_estimated'])->where('subject_type', 'video')->get()->groupBy('subject_id');
        $exactBandwidth = $this->sumValues(UsageSnapshot::query()->whereBetween('usage_date', [$range['from'], $range['to']])->where('metric', 'bandwidth_statistics')->where('subject_type', 'library')->get(), 0);
        $estimatedBandwidth = $this->sumValues(UsageSnapshot::query()->whereBetween('usage_date', [$range['from'], $range['to']])->where('metric', 'bandwidth_estimated')->where('subject_type', 'video')->get(), 0);
        $unallocatedBandwidth = $this->sumValues(UsageSnapshot::query()->whereBetween('usage_date', [$range['from'], $range['to']])->where('metric', 'bandwidth_unallocated')->get(), 0);
        $bandwidthCost = $this->costTotal($tenant->id, 'bunny_monthly_usage_amount', $range);
        $all = collect($videos)->map(function (array $video) use ($rows, $bandwidthCost, $estimatedBandwidth): array {
            $guid = (string) ($video['guid'] ?? '');
            $metrics = $rows->get($guid, collect())->groupBy('metric');
            $bytes = $this->sumValues($metrics->get('bandwidth_estimated', collect()), 0);
            $cost = bccomp($estimatedBandwidth, '0', 0) > 0 ? bcdiv(bcmul((string) $bandwidthCost, (string) $bytes, 10), (string) $estimatedBandwidth, 2) : '0.00';
            return [
                'guid' => $guid, 'title' => (string) ($video['title'] ?? $guid), 'thumbnail' => (string) ($video['thumbnailFileName'] ?? ''),
                'duration_seconds' => (int) ($video['length'] ?? 0), 'file_size_bytes' => (string) ($video['storageSize'] ?? '0'),
                'views' => $this->sumValues($metrics->get('views', collect()), 0),
                'watch_time_seconds' => $this->sumValues($metrics->get('watch_time', collect()), 0),
                'bandwidth_bytes' => (string) $bytes, 'bandwidth_quality' => 'estimated', 'bandwidth_method' => 'Exact Pull Zone daily bytes allocated by exact video view share; remainder is unallocated.',
                'cost' => $cost, 'cost_quality' => 'estimated', 'uploaded_at' => $video['dateUploaded'] ?? null, 'status' => $video['status'] ?? null,
            ];
        })->filter(fn ($video) => ($query === '' || str_contains(mb_strtolower($video['title']), mb_strtolower($query)))
            && ($statusFilter === '' || (string) $video['status'] === $statusFilter))->sort(function (array $left, array $right) use ($sortBy, $sortDirection): int {
                $comparison = match ($sortBy) {
                    'views' => bccomp((string) $left['views'], (string) $right['views'], 0),
                    'cost' => bccomp((string) $left['cost'], (string) $right['cost'], 2),
                    'file_size_bytes' => bccomp((string) $left['file_size_bytes'], (string) $right['file_size_bytes'], 0),
                    'title' => strcasecmp($left['title'], $right['title']),
                    default => strcmp((string) $left['uploaded_at'], (string) $right['uploaded_at']),
                };
                return $sortDirection === 'asc' ? $comparison : -$comparison;
            })->values();
        if ($request->query('format') === 'csv') {
            return $this->csvDownload('billing-videos-'.$range['from'].'-'.$range['to'].'.csv', $all->all(), ['guid','title','duration_seconds','file_size_bytes','views','watch_time_seconds','bandwidth_bytes','bandwidth_quality','cost','cost_quality','uploaded_at','status']);
        }
        $selected = $all->forPage($page, $perPage)->values();
        return response()->json([
            'data' => $selected, 'pagination' => ['current_page' => $page, 'per_page' => $perPage, 'total' => $all->count(), 'last_page' => max(1, (int) ceil($all->count() / $perPage))],
            'reconciliation' => ['estimated_video_bytes' => (string) (int) $estimatedBandwidth, 'unallocated_bytes' => (string) (int) $unallocatedBandwidth, 'exact_library_bytes' => (string) (int) $exactBandwidth, 'sum_matches' => (int) $estimatedBandwidth + (int) $unallocatedBandwidth === (int) $exactBandwidth, 'data_quality' => 'exact'],
        ]);
    }

    public function video(Request $request, string $guid): JsonResponse
    {
        $tenant = currentTenant(); abort_unless($this->isTenantAdmin($request, $tenant), 403);
        $range = $this->range($request);
        $metrics = UsageSnapshot::query()->whereBetween('usage_date', [$range['from'], $range['to']])->where('subject_type','video')->where('subject_id',$guid)->whereIn('metric',['views','watch_time','bandwidth_estimated'])->orderBy('usage_date')->get();
        $videoBytes = UsageSnapshot::query()->whereBetween('usage_date', [$range['from'], $range['to']])->where('metric','bandwidth_estimated')->where('subject_type','video')->orderBy('usage_date')->get()->groupBy(fn ($row) => $row->usage_date->toDateString());
        $libraryCosts = UsageSnapshot::query()->whereBetween('usage_date', [$range['from'], $range['to']])->where('metric','cost_preview')->where('subject_type','library')->where('subject_id','bunny_monthly_usage_amount')->get()->keyBy(fn ($row) => $row->usage_date->toDateString());
        $money = app(\App\Services\Billing\BillingMoneyCalculator::class);
        $days = $metrics->groupBy(fn ($row) => $row->usage_date->toDateString())->map(function ($day, $date) use ($guid, $videoBytes, $libraryCosts, $money): array {
            $items = $day->keyBy('metric')->map(fn ($row) => ['value'=>(string)$row->value,'quality'=>$row->data_quality,'method'=>$row->method])->all();
            $totalBytes = '0'; foreach ($videoBytes->get($date, collect()) as $row) $totalBytes = bcadd($totalBytes, (string) $row->value, 0);
            $thisVideoBytes = (string) ($day->firstWhere('metric', 'bandwidth_estimated')?->value ?? '0');
            $dailyCost = (string) ($libraryCosts->get($date)?->value ?? '0');
            $cost = bccomp($totalBytes, '0', 0) > 0 ? $money->multiply(bcdiv($thisVideoBytes, $totalBytes, 12), $dailyCost, '0', 2) : '0.00';
            $items['cost_estimated'] = ['value'=>$cost,'quality'=>'estimated','method'=>'Estimated daily library cost allocated by this video\'s share of estimated video bandwidth; library remainder is not attributed to a video.'];
            return $items;
        });
        return response()->json(['guid'=>$guid,'days'=>$days,'range'=>$range]);
    }

    public function statement(Request $request, string $period, BillingPdfService $pdf): StreamedResponse
    {
        $tenant = currentTenant(); abort_unless($this->isTenantAdmin($request, $tenant), 403);
        abort_unless(preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $period) === 1, 404);
        $lines = DB::table('billing_wallet_transactions')->where('tenant_id',$tenant->id)->whereIn('type',['usage_charge','adjustment'])
            ->where('meta->billing_period',$period)->orderBy('id')->get();
        $previews = DB::table('charge_previews')->where('tenant_id',$tenant->id)->where('billing_period',$period)->orderBy('metric')->get();
        $rows = [];
        foreach ($lines as $line) {
            $meta = json_decode((string)$line->meta,true) ?: [];
            $rows[] = ['metric'=>($meta['metric'] ?? $line->type),'units'=>($meta['units'] ?? '—'),'unit_price'=>($meta['unit_price'] ?? '—'),'amount'=>$line->amount.' '.$line->currency,'quality'=>($meta['cost_data_quality'] ?? 'exact'),'formula'=>($meta['formula'] ?? $line->reason),'reference'=>$line->reference,'raw_snapshot_id'=>($line->source_snapshot_id ?? '—')];
        }
        foreach ($previews as $preview) {
            if ($preview->status === 'charged' || $preview->status === 'adjusted') continue;
            $inputs = json_decode((string)$preview->calculation_inputs,true) ?: [];
            $rows[] = ['metric'=>$preview->metric.' ('.$preview->status.')','units'=>$preview->units,'unit_price'=>($preview->unit_price ?? '—'),'amount'=>'Expected: '.($preview->amount ?? '—').' '.($preview->currency ?? ''),'quality'=>($preview->amount_data_quality ?? '—'),'formula'=>($inputs['formula'] ?? $preview->hold_reason ?? '—'),'reference'=>'preview '.$preview->id,'raw_snapshot_id'=>($preview->source_snapshot_id ?? '—')];
        }
        if ($request->query('format') === 'csv') return $this->csvDownload('usage-statement-'.$period.'.csv', $rows, ['metric','units','unit_price','amount','quality','formula','reference','raw_snapshot_id']);
        $locale = $request->query('locale') === 'en' ? 'en' : 'ar';
        $pdfRows = ['Billing period / الفترة' => $period];
        foreach ($rows as $index => $row) $pdfRows[($locale === 'ar' ? 'البند ' : 'Line ').($index+1)] = implode(' | ', array_map(fn($key,$value)=>$key.': '.$value,array_keys($row),array_values($row)));
        $body = $pdf->render(($locale === 'ar' ? 'بيان الاستخدام' : 'Usage Statement').' '.$period, $tenant, $pdfRows, $locale);
        return response()->streamDownload(fn () => print($body), 'usage-statement-'.$period.'-'.$locale.'.pdf', ['Content-Type'=>'application/pdf','Cache-Control'=>'private, no-store']);
    }

    private function series($rows): array
    {
        $groups = $rows->groupBy(fn ($row) => $row->usage_date->toDateString()); $result = [];
        foreach ($groups as $date => $day) {
            $metrics = [];
            foreach (['bandwidth_statistics','views','watch_time','cost_preview'] as $metric) {
                $set = $day->where('metric',$metric);
                if ($set->isEmpty()) continue;
                $values = $metric === 'cost_preview' ? $set->groupBy('subject_id')->map(fn($entries)=>['value'=>$this->sumValues($entries,8),'quality'=>$this->quality($entries),'method'=>$entries->first()->method,'unit'=>$entries->first()->unit])->all() : ['value'=>$this->sumValues($set,0),'quality'=>$this->quality($set),'method'=>$set->first()->method,'unit'=>$set->first()->unit];
                $metrics[$metric] = $values;
            }
            $result[] = ['date'=>$date,'metrics'=>$metrics];
        }
        return ['daily'=>$result,'quality'=>['bandwidth'=>$this->quality($rows->where('metric','bandwidth_statistics')),'views'=>$this->quality($rows->where('metric','views')),'watch_time'=>$this->quality($rows->where('metric','watch_time')),'cost'=>$this->quality($rows->where('metric','cost_preview'))]];
    }

    private function averageCost(array $series): ?string
    {
        if ($series === []) return null;
        $total='0.00'; $days=0;
        foreach ($series as $day) {
            $dailyTotal='0.00';
            foreach (($day['metrics']['cost_preview'] ?? []) as $entry) $dailyTotal=bcadd($dailyTotal,(string)$entry['value'],2);
            if (bccomp($dailyTotal,'0.00',2)>0) { $total=bcadd($total,$dailyTotal,2); $days++; }
        }
        return $days ? bcdiv($total,(string)$days,2) : null;
    }

    private function costTotal(int $tenantId, string $metric, array $range): string
    {
        $rows=UsageSnapshot::query()->whereBetween('usage_date',[$range['from'],$range['to']])->where('metric','cost_preview')->where('subject_id',$metric)->get();
        $total='0.00'; foreach ($rows as $row) $total=bcadd($total,(string)$row->value,2); return $total;
    }

    private function quality($rows): string
    {
        if ($rows->contains(fn ($row) => $row->data_quality === 'estimated')) return 'estimated';
        return $rows->isEmpty() ? 'unavailable' : 'exact';
    }

    private function sumValues($rows, int $scale): string
    {
        $sum = '0'; foreach ($rows as $row) $sum = bcadd($sum, (string) $row->value, $scale); return $sum;
    }

    private function range(Request $request): array
    {
        $data=$request->validate(['from'=>['nullable','date_format:Y-m-d'],'to'=>['nullable','date_format:Y-m-d']]);
        $to=$data['to'] ?? now('UTC')->toDateString(); $from=$data['from'] ?? now('UTC')->subDays(29)->toDateString();
        abort_if($from>$to || now('UTC')->parse($from)->diffInDays(now('UTC')->parse($to))>366,422);
        return ['from'=>$from,'to'=>$to];
    }

    private function csvDownload(string $name, array $rows, array $headers): StreamedResponse
    {
        return response()->streamDownload(function () use ($rows,$headers): void {
            $stream=fopen('php://output','w'); fwrite($stream,"\xEF\xBB\xBF"); fputcsv($stream,$headers);
            foreach ($rows as $row) fputcsv($stream,array_map(fn($key)=>is_array($row)?($row[$key]??''):'',$headers)); fclose($stream);
        },$name,['Content-Type'=>'text/csv; charset=UTF-8','Cache-Control'=>'private, no-store']);
    }

    private function isTenantAdmin(Request $request, Tenant $tenant): bool
    {
        $membership=$request->user()?->memberships()->where('tenant_id',$tenant->id)->first();
        return (bool)($membership && $membership->roles()->whereIn('slug',['tenant_owner','admin','tenant_admin'])->exists());
    }
}
