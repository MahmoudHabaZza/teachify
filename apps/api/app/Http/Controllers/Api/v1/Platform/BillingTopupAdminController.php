<?php

namespace App\Http\Controllers\Api\v1\Platform;

use App\Http\Controllers\Controller;
use App\Models\Tenant;
use App\Services\Billing\BillingManualTopupService;
use App\Services\Billing\BillingMethodSettingsService;
use App\Services\Billing\BillingVoucherService;
use App\Services\Billing\BillingInvoiceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class BillingTopupAdminController extends Controller
{
    public function index(BillingMethodSettingsService $methods): JsonResponse
    {
        return response()->json([
            'methods' => collect(BillingMethodSettingsService::DEFAULTS)->map(fn ($default, $method) => ['method' => $method, 'default' => $default, 'enabled' => $methods->enabled($method, 0)])->values(),
            'transfer_details' => DB::table('billing_transfer_details')->orderBy('method')->get(),
            'pending_requests' => DB::table('billing_topup_requests')->join('tenants', 'tenants.id', '=', 'billing_topup_requests.tenant_id')->where('status', 'pending')->orderBy('billing_topup_requests.created_at')->select('billing_topup_requests.*', 'tenants.name as tenant_name')->get()->map(fn ($topup) => [...(array) $topup, 'receipt_url' => \Illuminate\Support\Facades\URL::temporarySignedRoute('platform.billing.topups.receipt', now()->addMinutes(10), ['topup' => $topup->id])]),
            'voucher_batches' => DB::table('billing_voucher_batches')->select('billing_voucher_batches.*')->selectSub(fn ($q) => $q->from('billing_vouchers')->selectRaw('COUNT(*)')->whereColumn('batch_id', 'billing_voucher_batches.id'), 'vouchers_count')->orderByDesc('id')->limit(100)->get(),
            'packages' => DB::table('billing_topup_packages')->orderByDesc('id')->get(),
            'invoices' => DB::table('billing_invoices')->join('tenants', 'tenants.id', '=', 'billing_invoices.tenant_id')->orderByDesc('billing_invoices.id')->limit(200)->select('billing_invoices.*', 'tenants.name as tenant_name')->get(),
            'gateway_fee_settings' => DB::table('billing_gateway_fee_settings')->get(),
            'alerts' => DB::table('billing_alerts')->whereIn('alert_type', ['manual_topup_pending','postpaid_invoice_overdue'])->whereNull('resolved_at')->orderByDesc('last_raised_at')->limit(100)->get(),
            'notification_webhooks' => DB::table('billing_topup_notification_webhooks')->get()->map(fn ($hook) => ['channel' => $hook->channel, 'endpoint' => Crypt::decryptString($hook->endpoint_encrypted), 'has_secret' => filled($hook->secret_encrypted), 'enabled' => (bool) $hook->enabled]),
            'document_branding' => DB::table('billing_document_branding')->first(),
        ]);
    }

    public function setDocumentBranding(Request $request): JsonResponse
    {
        $data = $request->validate([
            'legal_name' => ['nullable', 'string', 'max:180'], 'address' => ['nullable', 'string', 'max:2000'],
            'tax_id' => ['nullable', 'string', 'max:80'], 'logo' => ['nullable', 'file', 'mimes:png,jpg,jpeg', 'max:1024'],
        ]);
        $existing = DB::table('billing_document_branding')->first();
        $path = $existing?->logo_path;
        if ($request->hasFile('logo')) {
            $newPath = $request->file('logo')->store('billing/branding', 'local');
            if ($path) Storage::disk('local')->delete($path);
            $path = $newPath;
        }
        DB::table('billing_document_branding')->updateOrInsert(['id' => 1], [
            'legal_name' => $data['legal_name'] ?? null, 'address' => $data['address'] ?? null,
            'tax_id' => $data['tax_id'] ?? null, 'logo_path' => $path, 'updated_by' => $request->user()->id,
            'updated_at' => now(), 'created_at' => $existing?->created_at ?? now(),
        ]);
        $this->audit($request, 'billing_document_branding_updated', 'billing_document_branding', '1', ['legal_name' => $data['legal_name'] ?? null, 'tax_id' => $data['tax_id'] ?? null, 'logo_changed' => $request->hasFile('logo')]);
        return response()->json(['saved' => true, 'has_logo' => filled($path)]);
    }

    public function setMethod(Request $request, BillingMethodSettingsService $methods): JsonResponse
    {
        $data = $request->validate(['method' => ['required', Rule::in(array_keys(BillingMethodSettingsService::DEFAULTS))], 'enabled' => ['required', 'boolean'], 'tenant_id' => ['nullable', 'integer', 'exists:tenants,id']]);
        $methods->set($data['method'], $data['enabled'], isset($data['tenant_id']) ? (int) $data['tenant_id'] : null, $request->user()->id);
        return response()->json(['message' => __('billing.setting_saved')]);
    }

    public function setTransfer(Request $request): JsonResponse
    {
        $data = $request->validate(['method' => ['required', Rule::in(['instapay','mobile_wallet','bank_transfer'])], 'enabled' => ['required', 'boolean'], 'details' => ['required', 'array'], 'details.*' => ['nullable', 'string', 'max:500']]);
        DB::table('billing_transfer_details')->updateOrInsert(['method' => $data['method']], ['details' => json_encode($data['details'], JSON_THROW_ON_ERROR), 'enabled' => $data['enabled'], 'updated_by' => $request->user()->id, 'created_at' => now(), 'updated_at' => now()]);
        $this->audit($request, 'transfer_details_changed', 'transfer_method', $data['method'], ['enabled' => $data['enabled']]);
        return response()->json(['message' => __('billing.setting_saved')]);
    }

    public function setGatewayFee(Request $request): JsonResponse
    {
        $data = $request->validate(['tenant_id' => ['nullable', 'integer', 'exists:tenants,id'], 'fee_enabled' => ['required', 'boolean'], 'fee_percent' => ['required', 'string', 'regex:/^\d{1,3}(?:\.\d{1,4})?$/'], 'fee_fixed' => ['required', 'string', 'regex:/^\d{1,12}(?:\.\d{1,2})?$/']]);
        $scope = isset($data['tenant_id']) ? (int) $data['tenant_id'] : 0;
        DB::table('billing_gateway_fee_settings')->updateOrInsert(['tenant_scope_id' => $scope], ['tenant_id' => $data['tenant_id'] ?? null, 'fee_enabled' => $data['fee_enabled'], 'fee_percent' => $data['fee_percent'], 'fee_fixed' => $data['fee_fixed'], 'updated_by' => $request->user()->id, 'created_at' => now(), 'updated_at' => now()]);
        $this->audit($request, 'gateway_fee_setting_changed', 'gateway_fee', (string) $scope, $data);
        return response()->json(['message' => __('billing.setting_saved')]);
    }

    public function setNotificationWebhook(Request $request): JsonResponse
    {
        $data = $request->validate(['channel' => ['required', Rule::in(['telegram','whatsapp'])], 'endpoint' => ['required', 'url', 'max:2048'], 'secret' => ['nullable', 'string', 'max:500'], 'enabled' => ['required', 'boolean']]);
        $existing = DB::table('billing_topup_notification_webhooks')->where('channel', $data['channel'])->first();
        DB::table('billing_topup_notification_webhooks')->updateOrInsert(['channel' => $data['channel']], [
            'endpoint_encrypted' => Crypt::encryptString($data['endpoint']),
            'secret_encrypted' => ! empty($data['secret']) ? Crypt::encryptString($data['secret']) : $existing?->secret_encrypted,
            'enabled' => $data['enabled'], 'updated_by' => $request->user()->id, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->audit($request, 'notification_webhook_changed', 'topup_notification_webhook', $data['channel'], ['enabled' => $data['enabled'], 'has_secret' => ! empty($data['secret']) || filled($existing?->secret_encrypted)]);
        return response()->json(['message' => __('billing.setting_saved')]);
    }

    public function review(Request $request, int $topup, BillingManualTopupService $service): JsonResponse
    {
        $data = $request->validate(['decision' => ['required', 'in:approve,reject'], 'received_amount' => ['required_if:decision,approve', 'nullable', 'string', 'regex:/^(?=.*[1-9])\d{1,16}(?:\.\d{1,2})?$/'], 'reason' => ['required_if:decision,reject', 'nullable', 'string', 'min:3', 'max:2000']]);
        return response()->json($service->review($topup, $request->user(), $data['decision'], $data['received_amount'] ?? null, $data['reason'] ?? null));
    }

    public function receipt(Request $request, int $topup): BinaryFileResponse
    {
        $row = DB::table('billing_topup_requests')->where('id', $topup)->first();
        abort_unless($row, 404);
        abort_unless(\Illuminate\Support\Facades\Storage::disk('local')->exists($row->receipt_path), 404);
        return \Illuminate\Support\Facades\Storage::disk('local')->download($row->receipt_path, basename($row->receipt_path), ['Cache-Control' => 'private, no-store']);
    }

    public function generateVouchers(Request $request, BillingVoucherService $vouchers): \Symfony\Component\HttpFoundation\StreamedResponse
    {
        $data = $request->validate(['label' => ['required', 'string', 'max:120'], 'quantity' => ['required', 'integer', 'min:1', 'max:1000'], 'value' => ['required', 'string', 'regex:/^(?=.*[1-9])\d{1,16}(?:\.\d{1,2})?$/'], 'currency' => ['required', 'string', 'size:3'], 'expires_at' => ['nullable', 'date', 'after:now'], 'tenant_id' => ['nullable', 'integer', 'exists:tenants,id']]);
        $result = $vouchers->generateBatch($data + ['codes' => array_fill(0, $data['quantity'], true)], $request->user());
        $csv = fopen('php://temp', 'r+');
        fputcsv($csv, ['Voucher Code', 'Value', 'Currency', 'Batch']);
        foreach ($result['codes'] as $code) fputcsv($csv, [$code, $data['value'], strtoupper($data['currency']), $result['batch_id']]);
        rewind($csv); $contents = stream_get_contents($csv); fclose($csv);
        $this->audit($request, 'voucher_codes_exported_once', 'voucher_batch', (string) $result['batch_id'], ['count' => count($result['codes'])]);
        return response()->streamDownload(fn () => print($contents), 'voucher-batch-'.$result['batch_id'].'.csv', ['Content-Type' => 'text/csv; charset=UTF-8', 'X-Voucher-Batch' => (string) $result['batch_id']]);
    }

    public function exportBatch(Request $request, int $batch): JsonResponse
    {
        $rows = DB::table('billing_vouchers')->where('batch_id', $batch)->count();
        abort_unless(DB::table('billing_voucher_batches')->where('id', $batch)->exists(), 404);
        $this->audit($request, 'voucher_export_attempted', 'voucher_batch', (string) $batch, ['codes_returned' => false, 'count' => $rows]);
        return response()->json(['message' => __('billing.voucher_plaintext_unavailable'), 'count' => $rows], 410);
    }

    public function revokeBatch(Request $request, int $batch): JsonResponse
    {
        DB::transaction(function () use ($request, $batch): void {
            $row = DB::table('billing_voucher_batches')->where('id', $batch)->lockForUpdate()->firstOrFail();
            DB::table('billing_voucher_batches')->where('id', $batch)->update(['revoked_at' => now(), 'updated_at' => now()]);
            DB::table('billing_payment_audits')->insert(['actor_id' => $request->user()->id, 'action' => 'voucher_batch_revoked', 'subject_type' => 'voucher_batch', 'subject_id' => (string) $batch, 'data' => json_encode(['previous_revoked_at' => $row->revoked_at], JSON_THROW_ON_ERROR), 'created_at' => now()]);
        });
        return response()->json(['message' => __('billing.voucher_batch_revoked')]);
    }

    public function savePackage(Request $request, ?int $package = null): JsonResponse
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:120'], 'currency' => ['required', 'string', 'size:3'], 'price' => ['required', 'string', 'regex:/^(?=.*[1-9])\d{1,16}(?:\.\d{1,2})?$/'], 'credit_amount' => ['required', 'string', 'regex:/^(?=.*[1-9])\d{1,16}(?:\.\d{1,2})?$/'], 'bonus_amount' => ['nullable', 'string', 'regex:/^\d{1,16}(?:\.\d{1,2})?$/'], 'active' => ['required', 'boolean']]);
        if ($package) DB::table('billing_topup_packages')->where('id', $package)->update($data + ['updated_at' => now()]);
        else $package = DB::table('billing_topup_packages')->insertGetId($data + ['created_by' => $request->user()->id, 'created_at' => now(), 'updated_at' => now()]);
        $this->audit($request, 'package_saved', 'topup_package', (string) $package, $data);
        return response()->json(['id' => $package]);
    }

    public function setPostpaid(Request $request, Tenant $tenant, BillingInvoiceService $invoices): JsonResponse
    {
        $data = $request->validate(['trusted' => ['required', 'boolean'], 'credit_limit' => ['required', 'string', 'regex:/^\d{1,16}(?:\.\d{1,2})?$/'], 'grace_days' => ['required', 'integer', 'min:0', 'max:365'], 'restriction_policy' => ['required', Rule::in(['warn','block_uploads','pause_playback'])]]);
        $invoices->setPostpaid($tenant, $data['trusted'], $data['credit_limit'], $data['grace_days'], $data['restriction_policy'], $request->user()->id);
        return response()->json(['message' => __('billing.setting_saved')]);
    }

    public function setWalletPolicy(Request $request, Tenant $tenant): JsonResponse
    {
        $data = $request->validate([
            'low_balance_threshold' => ['required', 'string', 'regex:/^\d{1,16}(?:\.\d{1,2})?$/'],
            'zero_balance_policy' => ['required', Rule::in(['warn_only', 'block_uploads', 'pause_playback', 'grace'])],
            'grace_days' => ['required_if:zero_balance_policy,grace', 'integer', 'min:1', 'max:365'],
            'grace_restriction' => ['required_if:zero_balance_policy,grace', Rule::in(['block_uploads', 'pause_playback'])],
        ]);
        $settings = $tenant->settings_json ?? [];
        data_set($settings, 'billing.low_balance_threshold', $data['low_balance_threshold']);
        data_set($settings, 'billing.zero_balance_policy', $data['zero_balance_policy']);
        data_set($settings, 'billing.zero_balance_grace_days', (int) ($data['grace_days'] ?? 0));
        data_set($settings, 'billing.zero_balance_grace_restriction', $data['grace_restriction'] ?? null);
        if ($data['zero_balance_policy'] !== 'grace') data_forget($settings, 'billing.zero_balance_since');
        $tenant->forceFill(['settings_json' => $settings])->save();
        $this->audit($request, 'tenant_wallet_policy_changed', 'tenant', (string) $tenant->id, [
            'low_balance_threshold' => $data['low_balance_threshold'],
            'zero_balance_policy' => $data['zero_balance_policy'],
            'grace_days' => (int) ($data['grace_days'] ?? 0),
            'grace_restriction' => $data['grace_restriction'] ?? null,
        ]);
        return response()->json(['message' => __('billing.setting_saved')]);
    }

    public function getWalletPolicy(Tenant $tenant): JsonResponse
    {
        $billing = data_get($tenant->settings_json, 'billing', []);
        return response()->json([
            'low_balance_threshold' => (string) ($billing['low_balance_threshold'] ?? '0.00'),
            'zero_balance_policy' => (string) ($billing['zero_balance_policy'] ?? 'warn_only'),
            'grace_days' => (int) ($billing['zero_balance_grace_days'] ?? 7),
            'grace_restriction' => (string) ($billing['zero_balance_grace_restriction'] ?? 'block_uploads'),
        ]);
    }

    public function generateInvoice(Request $request, Tenant $tenant, BillingInvoiceService $invoices): JsonResponse
    {
        $data = $request->validate(['billing_period' => ['required', 'date_format:Y-m']]);
        return response()->json($invoices->generate($tenant, $data['billing_period']), 201);
    }

    private function audit(Request $request, string $action, string $type, string $id, array $data): void
    {
        DB::table('billing_payment_audits')->insert(['actor_id' => $request->user()->id, 'action' => $action, 'subject_type' => $type, 'subject_id' => $id, 'data' => json_encode($data, JSON_THROW_ON_ERROR), 'created_at' => now()]);
    }
}
