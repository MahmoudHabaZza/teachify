<?php

namespace App\Http\Controllers\Api\Platform;

use App\Http\Controllers\Controller;
use App\Models\PricingVersion;
use App\Models\BunnyRawSnapshot;
use App\Models\Tenant;
use App\Models\TenantBunnySetting;
use App\Services\Billing\BillingRuntimeSettingService;
use App\Services\Billing\BunnyInvoiceCheckService;
use App\Services\Bunny\DTO\BunnyApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class BunnyUsageAdminController extends Controller
{
    public function index(): JsonResponse
    {
        $accountSnapshot = DB::table('bunny_raw_snapshots')->whereNull('tenant_id')->where('scope', 'account_billing_details')->orderByDesc('fetched_at')->first();
        $accountBilling = null;
        if ($accountSnapshot) {
            $raw = \Illuminate\Support\Facades\Crypt::decryptString($accountSnapshot->raw_body);
            $response = new BunnyApiResponse($accountSnapshot->endpoint, null, $raw, (int) $accountSnapshot->http_status);
            $accountFields = ['Balance', 'ThisMonthCharges', 'MonthlyChargesEUTraffic', 'MonthlyChargesUSTraffic', 'MonthlyChargesASIATraffic', 'MonthlyChargesAFTraffic', 'MonthlyChargesSATraffic', 'MonthlyChargesStorage', 'MonthlyBandwidthUsed'];
            $accountBilling = ['fetched_at' => $accountSnapshot->fetched_at, 'source_snapshot_id' => $accountSnapshot->id, 'data_quality' => 'exact'];
            foreach ($accountFields as $field) $accountBilling[$field] = $response->decimalField($field);
        }
        $tenants = Tenant::withoutGlobalScopes()->orderBy('name')->get(['id','name']);
        $tenantIds = $tenants->pluck('id');
        $settings = TenantBunnySetting::withoutGlobalScopes()->whereIn('tenant_id',$tenantIds)->get()->keyBy('tenant_id');
        $previews = DB::table('charge_previews')->whereIn('tenant_id',$tenantIds)->where('billing_period',now('UTC')->format('Y-m'))->orderBy('metric')->get()->groupBy('tenant_id');
        $violations = DB::table('bunny_feature_violations')->whereIn('tenant_id',$tenantIds)->whereNull('resolved_at')->get()->groupBy('tenant_id');
        $wallets = DB::table('billing_wallets')->whereIn('tenant_id',$tenantIds)->get()->keyBy('tenant_id');
        $chargeTotals = DB::table('billing_wallet_transactions')->whereIn('tenant_id',$tenantIds)->where('type','usage_charge')->where('meta->billing_period',now('UTC')->format('Y-m'))->select('tenant_id','currency')->selectRaw('SUM(ABS(amount)) AS total')->groupBy('tenant_id','currency')->get()->groupBy('tenant_id');
        return response()->json([
            'charging_mode' => app(BillingRuntimeSettingService::class)->mode(),
            'storage_pricing_mode' => app(\App\Services\Billing\BillingStoragePricingService::class)->mode(),
            'account_billing' => $accountBilling,
            'wallet_liabilities' => DB::table('billing_wallets')->select('currency')->selectRaw('SUM(balance) AS balance_total')->groupBy('currency')->get(),
            'tenants' => $tenants->map(function (Tenant $tenant) use ($settings,$previews,$violations,$wallets,$chargeTotals): array {
                $setting = $settings->get($tenant->id);
                return [
                    'id' => $tenant->id,
                    'name' => $tenant->name,
                    'charging_mode' => app(BillingRuntimeSettingService::class)->mode($tenant->id),
                    'sync_status' => $setting?->last_sync_status,
                    'last_synced_at' => $setting?->last_synced_at?->toIso8601String(),
                    'wallet_balance' => $wallets->get($tenant->id)?->balance ?? '0.00',
                    'wallet_currency' => $wallets->get($tenant->id)?->currency ?? $tenant->currency,
                    'charges' => $chargeTotals->get($tenant->id,collect())->values(),
                    'previews' => $previews->get($tenant->id,collect())->values(),
                    'active_violations' => $violations->get($tenant->id,collect())->values(),
                ];
            }),
            'reconciliation_runs' => DB::table('reconciliation_runs')->orderByDesc('ran_at')->limit(60)->get(),
            'held_previews' => DB::table('charge_previews')->whereIn('status', ['held', 'shadow'])->orderBy('held_since')->limit(200)->get(),
            'pricing_versions' => PricingVersion::withoutGlobalScopes()->with(['tenant' => fn ($query) => $query->withoutGlobalScopes()->select('id','name')])->orderByDesc('effective_from')->limit(200)->get(),
            'region_mappings' => DB::table('bunny_region_mappings')->orderBy('geo_key')->get(),
            'alerts' => DB::table('billing_alerts')->whereNull('resolved_at')->orderByDesc('last_raised_at')->limit(200)->get(),
            'max_hold_hours' => (int) config('billing.max_hold_hours', 72),
            'invoice_checks' => DB::table('bunny_invoice_checks')->orderByDesc('id')->limit(100)->get(),
        ]);
    }

    public function auditLog(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'actor_id' => ['nullable','integer','min:1'], 'tenant_id' => ['nullable','integer','min:1'],
            'action' => ['nullable','string','max:100'], 'from' => ['nullable','date_format:Y-m-d'],
            'to' => ['nullable','date_format:Y-m-d'], 'page' => ['nullable','integer','min:1'],
        ]);
        $query = DB::table('billing_payment_audits as a')->leftJoin('users as u','u.id','=','a.actor_id')->leftJoin('tenants as t','t.id','=','a.tenant_id')
            ->select(['a.id','a.actor_id','u.name as actor_name','a.tenant_id','t.name as tenant_name','a.action','a.subject_type','a.subject_id','a.data','a.created_at'])
            ->when(isset($filters['actor_id']),fn($q)=>$q->where('a.actor_id',$filters['actor_id']))
            ->when(isset($filters['tenant_id']),fn($q)=>$q->where('a.tenant_id',$filters['tenant_id']))
            ->when(isset($filters['action']),fn($q)=>$q->where('a.action','like','%'.$filters['action'].'%'))
            ->when(isset($filters['from']),fn($q)=>$q->whereDate('a.created_at','>=',$filters['from']))
            ->when(isset($filters['to']),fn($q)=>$q->whereDate('a.created_at','<=',$filters['to']))
            ->orderByDesc('a.id');
        return response()->json($query->paginate(50));
    }

    public function recheckPreview(Request $request, int $preview): JsonResponse
    {
        $row = DB::table('charge_previews')->where('id',$preview)->first();
        abort_unless($row && in_array($row->status,['held','shadow'],true),404);
        \App\Jobs\SyncTenantBunnyUsageJob::dispatch((int)$row->tenant_id)->onQueue('billing');
        DB::table('billing_payment_audits')->insert(['actor_id'=>$request->user()->id,'tenant_id'=>$row->tenant_id,'action'=>'held_usage_recheck_requested','subject_type'=>'charge_preview','subject_id'=>(string)$row->id,'data'=>json_encode(['period'=>$row->billing_period,'metric'=>$row->metric],JSON_THROW_ON_ERROR),'created_at'=>now('UTC')]);
        return response()->json(['queued'=>true,'message'=>'A tenant sync was queued. The system will release the hold only if freshness, completeness, reconciliation, pricing, mode, and wallet checks pass.'],202);
    }

    public function setMode(Request $request, BillingRuntimeSettingService $settings): JsonResponse
    {
        $data = $request->validate([
            'mode' => ['required', 'in:shadow,live,inherit'],
            'confirmation' => ['required', 'string', 'max:200'],
            'tenant_id' => ['nullable', 'integer', 'exists:tenants,id'],
        ]);
        if ($data['mode'] === 'live' && $data['confirmation'] !== 'ENABLE LIVE BUNNY BILLING') {
            throw ValidationException::withMessages(['confirmation' => ['Type ENABLE LIVE BUNNY BILLING to confirm live wallet deductions.']]);
        }
        $previous = $settings->mode(isset($data['tenant_id']) ? (int) $data['tenant_id'] : null);
        $actorId = (int) $request->user()->id;
        DB::transaction(function () use ($data, $previous, $actorId, $settings): void {
            if ($data['mode'] === 'inherit') {
                if (! isset($data['tenant_id'])) throw ValidationException::withMessages(['tenant_id' => ['A tenant is required to remove a mode override.']]);
                $settings->forget('charging_mode', $actorId, (int) $data['tenant_id']);
            } else {
                $settings->put('charging_mode', $data['mode'], $actorId, isset($data['tenant_id']) ? (int) $data['tenant_id'] : null);
            }
            DB::table('billing_mode_audits')->insert([
                'tenant_id' => $data['tenant_id'] ?? null,
                'actor_id' => $actorId,
                'previous_mode' => $previous,
                'new_mode' => $data['mode'] === 'inherit' ? 'inherit' : $data['mode'],
                'confirmation' => $data['confirmation'],
                'created_at' => now('UTC'),
            ]);
        });
        return response()->json(['mode' => $data['mode'] === 'inherit' ? $settings->mode((int) $data['tenant_id']) : $data['mode'], 'previous_mode' => $previous]);
    }

    public function storePricing(Request $request): JsonResponse
    {
        $data = $request->validate([
            'tenant_id' => ['nullable', 'integer', 'exists:tenants,id'],
            'metric' => ['required', 'in:bunny_monthly_usage_amount,storage'],
            'unit_price' => ['required', 'regex:/^\d+(?:\.\d{1,12})?$/'],
            'markup_percent' => ['required', 'regex:/^\d+(?:\.\d{1,6})?$/'],
            'currency' => ['required', 'regex:/^[A-Z]{3}$/'],
            'unit' => ['required', 'string', 'max:24'],
            'effective_from' => ['required', 'date'],
        ]);
        if ($data['currency'] !== config('billing.currency', 'USD')) {
            throw ValidationException::withMessages(['currency' => ['Configured pricing currency must match the Bunny account billing currency. Currency conversion is not configured.']]);
        }
        $effective = now('UTC')->parse($data['effective_from']);
        if ($effective->day !== 1 || $effective->lessThan(now('UTC')->startOfMonth())) {
            throw ValidationException::withMessages(['effective_from' => ['Prices take effect at a UTC calendar-month boundary so cumulative Bunny MonthlyUsage is never repriced retroactively.']]);
        }
        DB::transaction(function () use ($data, $effective, $request): void {
            $versions = PricingVersion::query()->where('metric', $data['metric'])
                ->when(isset($data['tenant_id']), fn ($q) => $q->where('tenant_id', $data['tenant_id']), fn ($q) => $q->whereNull('tenant_id'))
                ->lockForUpdate()->get();
            if ($versions->contains(fn (PricingVersion $version) => $version->effective_from->equalTo($effective))) {
                throw ValidationException::withMessages(['effective_from' => ['A price version already exists at this effective date.']]);
            }
            $previous = $versions->filter(fn (PricingVersion $version) => $version->effective_from->lessThan($effective)
                && ($version->effective_to === null || $version->effective_to->greaterThan($effective)))
                ->sortByDesc('effective_from')->first();
            $next = $versions->filter(fn (PricingVersion $version) => $version->effective_from->greaterThan($effective))->sortBy('effective_from')->first();
            if ($previous) $previous->forceFill(['effective_to' => $effective])->save();
            PricingVersion::create($data + [
                'effective_to' => $next?->effective_from,
                'created_by' => $request->user()->id,
                'markup_percent' => $data['markup_percent'],
                'meta' => ['basis' => 'configured by super admin'],
            ]);
        });
        return response()->json(['saved' => true], 201);
    }

    public function invoiceCheck(Request $request, BunnyInvoiceCheckService $invoiceChecks): JsonResponse
    {
        $data = $request->validate([
            'billing_period' => ['required', 'date_format:Y-m'],
            'pull_zone_id' => ['required', 'integer', 'min:1'],
            'invoice_amount' => ['required', 'regex:/^-?\d+(?:\.\d{1,8})?$/'],
            'currency' => ['required', 'regex:/^[A-Z]{3}$/'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
        return response()->json($invoiceChecks->check($data['billing_period'], (int) $data['pull_zone_id'], $data['invoice_amount'], $data['currency'], (int) $request->user()->id, $data['notes'] ?? null));
    }

    public function snapshot(BunnyRawSnapshot $snapshot): JsonResponse
    {
        $raw = $snapshot->raw_body;
        $redacted = preg_replace(
            '/("(?:ApiKey|ReadOnlyApiKey|AccessKey|Secret|Password)"\s*:\s*)("(?:\\\\.|[^"\\\\])*"|[^,}\]]+)/i',
            '$1"[REDACTED]"',
            $raw,
        ) ?? '[redacted payload unavailable]';
        return response()->json([
            'id' => $snapshot->id,
            'tenant_id' => $snapshot->tenant_id,
            'scope' => $snapshot->scope,
            'endpoint' => $snapshot->endpoint,
            'request_params' => $snapshot->request_params,
            'range_from' => $snapshot->range_from?->toIso8601String(),
            'range_to' => $snapshot->range_to?->toIso8601String(),
            'payload_hash' => $snapshot->payload_hash,
            'fetched_at' => $snapshot->fetched_at?->toIso8601String(),
            'http_status' => $snapshot->http_status,
            'redacted_raw_response' => $redacted,
            'redaction_applied' => $redacted !== $raw,
        ]);
    }

    public function storeRegionMapping(Request $request): JsonResponse
    {
        $data = $request->validate([
            'geo_key' => ['required', 'string', 'max:100'],
            'billing_region' => ['required', 'string', 'max:100'],
            'mapping_status' => ['required', 'in:unconfirmed,confirmed'],
            'confirmation_source' => ['nullable', 'string', 'max:2000', 'required_if:mapping_status,confirmed'],
        ]);
        DB::table('bunny_region_mappings')->updateOrInsert(['geo_key' => $data['geo_key']], [
            'billing_region' => $data['billing_region'],
            'mapping_status' => $data['mapping_status'],
            'confirmation_source' => $data['confirmation_source'] ?? null,
            'updated_by' => $request->user()->id,
            'updated_by_at' => now('UTC'),
            'created_at' => now('UTC'),
            'updated_at' => now('UTC'),
        ]);
        return response()->json(['saved' => true, 'cost_data_quality' => $data['mapping_status'] === 'confirmed' ? 'exact' : 'estimated']);
    }

    public function setStoragePricingMode(Request $request, BillingRuntimeSettingService $settings): JsonResponse
    {
        $data = $request->validate([
            'mode' => ['required', 'in:held,library_storage_usage,bundled_in_bandwidth'],
            'tenant_id' => ['nullable', 'integer', 'exists:tenants,id'],
        ]);
        $tenantId = isset($data['tenant_id']) ? (int) $data['tenant_id'] : null;
        $previous = $settings->get('storage_pricing_mode', $tenantId) ?: 'held';
        $settings->put('storage_pricing_mode', $data['mode'], (int) $request->user()->id, $tenantId);
        DB::table('billing_payment_audits')->insert([
            'actor_id' => $request->user()->id, 'tenant_id' => $tenantId,
            'action' => 'storage_pricing_mode_changed', 'subject_type' => 'billing_setting',
            'subject_id' => 'storage_pricing_mode',
            'data' => json_encode(['previous' => $previous, 'new' => $data['mode']], JSON_THROW_ON_ERROR),
            'created_at' => now('UTC'),
        ]);
        return response()->json(['mode' => $data['mode'], 'previous_mode' => $previous]);
    }
}
