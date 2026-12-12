<?php

namespace App\Http\Controllers\Api\v1;

use App\Http\Controllers\Controller;
use App\Models\Tenant;
use App\Models\User;
use App\Services\Billing\BillingManualTopupService;
use App\Services\Billing\BillingMethodSettingsService;
use App\Services\Billing\BillingPdfService;
use App\Services\Billing\BillingVoucherService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class TenantBillingTopupController extends Controller
{
    public function index(Request $request, BillingMethodSettingsService $methods): JsonResponse
    {
        $tenant = currentTenant();
        abort_unless($this->isTenantAdmin($request->user(), $tenant), 403);
        $wallet = app(\App\Services\Billing\BillingWalletService::class)->wallet($tenant);
        $locale = $request->query('locale') === 'en' ? 'en' : 'ar';
        return response()->json([
            'wallet' => ['balance' => $wallet->balance, 'currency' => $wallet->currency],
            'methods' => $methods->settingsFor($tenant->id),
            'transfer_details' => DB::table('billing_transfer_details')->where('enabled', true)->get()->map(fn ($row) => ['method' => $row->method, 'details' => json_decode($row->details, true)]),
            'packages' => $methods->enabled('package', $tenant->id) ? DB::table('billing_topup_packages')->where('active', true)->where('currency', $wallet->currency)->orderBy('price')->get() : [],
            'requests' => DB::table('billing_topup_requests')->where('tenant_id', $tenant->id)->latest('id')->limit(30)->get(['id','reference','method','status','claimed_amount','received_amount','currency','review_reason','created_at']),
            'receipts' => DB::table('billing_credit_receipts')->where('tenant_id', $tenant->id)->latest('id')->limit(50)->get(['id','receipt_number','method','reference','issued_at'])->map(fn ($receipt) => [...(array) $receipt, 'url' => \Illuminate\Support\Facades\URL::temporarySignedRoute('billing.receipt', now()->addMinutes(10), ['receipt' => $receipt->id, 'locale' => $locale])]),
            'invoices' => DB::table('billing_invoices')->where('tenant_id', $tenant->id)->orderByDesc('billing_period')->get(['id','number','billing_period','currency','total','paid_amount','status','due_at'])->map(fn ($invoice) => [...(array) $invoice, 'due_amount' => bcsub((string) $invoice->total, (string) $invoice->paid_amount, 2)]),
        ]);
    }

    public function submit(Request $request, BillingManualTopupService $topups): JsonResponse
    {
        $tenant = currentTenant();
        abort_unless($this->isTenantAdmin($request->user(), $tenant), 403);
        $data = $request->validate([
            'method' => ['required', 'string', 'in:instapay,mobile_wallet,bank_transfer'],
            'claimed_amount' => ['required', 'string', 'regex:/^(?=.*[1-9])\d{1,16}(?:\.\d{1,2})?$/'],
            'currency' => ['required', 'string', 'size:3'], 'transaction_number' => ['required', 'string', 'max:160'],
            'transferred_at' => ['required', 'date', 'before_or_equal:today'], 'package_id' => ['nullable', 'integer', 'exists:billing_topup_packages,id'],
            'invoice_id' => ['nullable', 'integer', 'exists:billing_invoices,id'],
            'receipt' => ['required', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:10240'],
        ]);
        $topup = $topups->submit($tenant, $request->user(), $data, $request->file('receipt'));
        return response()->json(['message' => __('billing.topup_submitted'), 'request' => $topup], 201);
    }

    public function redeem(Request $request, BillingVoucherService $vouchers): JsonResponse
    {
        $tenant = currentTenant();
        abort_unless($this->isTenantAdmin($request->user(), $tenant), 403);
        $data = $request->validate(['code' => ['required', 'string', 'max:80']]);
        $result = $vouchers->redeem($tenant, $request->user(), $data['code'], (string) $request->ip());
        return response()->json(['message' => __('billing.voucher_redeemed'), 'already_applied' => $result['already_applied'], 'wallet' => ['balance' => $result['wallet']->balance, 'currency' => $result['wallet']->currency]]);
    }

    public function cancel(Request $request, int $topup): JsonResponse
    {
        $tenant = currentTenant();
        abort_unless($this->isTenantAdmin($request->user(), $tenant), 403);
        DB::transaction(function () use ($request, $tenant, $topup): void {
            $row = DB::table('billing_topup_requests')->where('id', $topup)->where('tenant_id', $tenant->id)->lockForUpdate()->firstOrFail();
            if ($row->status !== 'pending') abort(409, 'Only pending top-up requests can be cancelled.');
            DB::table('billing_topup_requests')->where('id', $topup)->update(['status' => 'cancelled', 'updated_at' => now()]);
            DB::table('billing_alerts')->where('tenant_id', $tenant->id)->where('alert_type', 'manual_topup_pending')->where('details->request_id', $topup)->whereNull('resolved_at')->update(['resolved_at' => now(), 'updated_at' => now()]);
            DB::table('billing_payment_audits')->insert(['actor_id' => $request->user()->id, 'tenant_id' => $tenant->id, 'action' => 'topup_cancelled', 'subject_type' => 'topup_request', 'subject_id' => (string) $topup, 'data' => json_encode(['reference' => $row->reference], JSON_THROW_ON_ERROR), 'created_at' => now()]);
        });
        return response()->json(['message' => __('billing.topup_cancelled')]);
    }

    public function receipt(Request $request, int $receipt, BillingPdfService $pdf): \Symfony\Component\HttpFoundation\StreamedResponse
    {
        $tenant = currentTenant();
        abort_unless($this->isTenantAdmin($request->user(), $tenant), 403);
        $row = DB::table('billing_credit_receipts')->where('id', $receipt)->where('tenant_id', $tenant->id)->first();
        abort_unless($row, 404);
        $transaction = DB::table('billing_wallet_transactions')->where('id', $row->wallet_transaction_id)->where('tenant_id', $tenant->id)->first();
        abort_unless($transaction, 404);
        $locale = $request->query('locale') === 'en' ? 'en' : 'ar';
        $title = $locale === 'ar' ? 'إيصال شحن المحفظة' : 'Wallet Credit Receipt';
        $bytes = $pdf->render($title.' '.$row->receipt_number, $tenant, [
            $locale === 'ar' ? 'رقم الإيصال' : 'Receipt number' => $row->receipt_number,
            $locale === 'ar' ? 'الطريقة' : 'Method' => $row->method,
            $locale === 'ar' ? 'المبلغ' : 'Amount' => $transaction->amount.' '.$transaction->currency,
            $locale === 'ar' ? 'التاريخ UTC' : 'Date UTC' => $row->issued_at,
            $locale === 'ar' ? 'المرجع' : 'Reference' => $row->reference,
            $locale === 'ar' ? 'المعتمد' : 'Approver' => $row->approved_by ?? ($locale === 'ar' ? 'آلي' : 'Automatic'),
        ], $locale);
        return response()->streamDownload(fn () => print($bytes), $row->receipt_number.'-'.$locale.'.pdf', ['Content-Type' => 'application/pdf', 'Cache-Control' => 'private, no-store']);
    }

    public function invoice(Request $request, int $invoice, BillingPdfService $pdf): \Symfony\Component\HttpFoundation\StreamedResponse
    {
        $tenant = currentTenant();
        abort_unless($this->isTenantAdmin($request->user(), $tenant), 403);
        $row = DB::table('billing_invoices')->where('id', $invoice)->where('tenant_id', $tenant->id)->first();
        abort_unless($row, 404);
        $lines = DB::table('billing_invoice_lines')->where('invoice_id', $row->id)->orderBy('id')->get();
        if ($request->query('format') === 'csv') {
            $output = fopen('php://temp', 'r+');
            fputcsv($output, ['Invoice', $row->number]);
            fputcsv($output, ['Period UTC', $row->billing_period]);
            fputcsv($output, ['Currency', $row->currency]);
            fputcsv($output, ['Total', $row->total]);
            fputcsv($output, ['Paid', $row->paid_amount]);
            fputcsv($output, ['Metric', 'Units', 'Unit price', 'Amount', 'Units quality', 'Amount quality', 'Formula']);
            foreach ($lines as $line) fputcsv($output, [$line->metric, $line->units, $line->unit_price, $line->amount, $line->units_data_quality, $line->amount_data_quality, $line->formula]);
            rewind($output); $contents = stream_get_contents($output); fclose($output);
            return response()->streamDownload(fn () => print($contents), $row->number.'.csv', ['Content-Type' => 'text/csv; charset=UTF-8', 'Cache-Control' => 'private, no-store']);
        }
        $locale = $request->query('locale') === 'en' ? 'en' : 'ar';
        $fields = $locale === 'ar'
            ? ['رقم الفاتورة'=>$row->number, 'الفترة UTC'=>$row->billing_period, 'العملة'=>$row->currency, 'الإجمالي'=>$row->total, 'المدفوع'=>$row->paid_amount, 'الحالة'=>$row->status, 'الاستحقاق'=>$row->due_at]
            : ['Invoice number'=>$row->number, 'Period UTC'=>$row->billing_period, 'Currency'=>$row->currency, 'Total'=>$row->total, 'Paid'=>$row->paid_amount, 'Status'=>$row->status, 'Due date'=>$row->due_at];
        foreach ($lines as $index => $line) {
            $fields[($locale === 'ar' ? 'بند ' : 'Line ').($index + 1)] = $line->metric.' | units '.$line->units.' ('.$line->units_data_quality.') | unit price '.$line->unit_price.' | amount '.$line->amount.' ('.$line->amount_data_quality.') | '.$line->formula;
        }
        $title = $locale === 'ar' ? 'فاتورة استخدام' : 'Usage Invoice';
        $bytes = $pdf->render($title.' '.$row->number, $tenant, $fields, $locale);
        return response()->streamDownload(fn () => print($bytes), $row->number.'-'.$locale.'.pdf', ['Content-Type' => 'application/pdf', 'Cache-Control' => 'private, no-store']);
    }

    private function isTenantAdmin(User $user, Tenant $tenant): bool
    {
        $membership = $user->memberships()->where('tenant_id', $tenant->id)->first();
        return (bool) ($membership && $membership->roles()->whereIn('slug', ['tenant_owner','admin','tenant_admin'])->exists());
    }

}
