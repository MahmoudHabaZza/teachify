<?php

namespace App\Services\Billing;

use App\Models\Tenant;
use App\Models\PlatformAdmin;
use App\Models\TenantUser;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class BillingManualTopupService
{
    public function __construct(private readonly BillingMethodSettingsService $methods, private readonly BillingWalletService $wallets, private readonly BillingCreditReceiptService $receipts) {}

    public function submit(Tenant $tenant, User $user, array $data, UploadedFile $receipt): object
    {
        if (! $this->methods->enabled('manual', $tenant->id)) throw ValidationException::withMessages(['method' => ['Manual top-ups are disabled.']]);
        $rateKey = 'billing-manual-topup:tenant:'.$tenant->id;
        if (RateLimiter::tooManyAttempts($rateKey, 5)) throw ValidationException::withMessages(['method' => ['Too many manual top-up requests. Try again later.']]);
        RateLimiter::hit($rateKey, 60);
        $wallet = app(BillingWalletService::class)->wallet($tenant);
        if (strtoupper($data['currency']) !== $wallet->currency) throw ValidationException::withMessages(['currency' => ['Top-up currency must match the tenant wallet.']]);
        $transactionNumber = trim($data['transaction_number']);
        if (! empty($data['package_id'])) {
            $package = DB::table('billing_topup_packages')->where('id', $data['package_id'])->where('active', true)->first();
            if (! $package || $package->currency !== $wallet->currency || bccomp((string) $package->price, (string) $data['claimed_amount'], 2) !== 0) {
                throw ValidationException::withMessages(['package_id' => ['The selected package is unavailable or its price does not match the request.']]);
            }
        }
        if (! empty($data['invoice_id'])) {
            $invoice = DB::table('billing_invoices')->where('id', $data['invoice_id'])->where('tenant_id', $tenant->id)->whereIn('status', ['open','partial','overdue'])->first();
            if (! $invoice || $invoice->currency !== $wallet->currency || bccomp((string) $data['claimed_amount'], bcsub((string) $invoice->total, (string) $invoice->paid_amount, 2), 2) > 0) {
                throw ValidationException::withMessages(['invoice_id' => ['The invoice is unavailable or the payment exceeds its outstanding balance.']]);
            }
        }
        if (DB::table('billing_topup_requests')->where('method', $data['method'])->where('transaction_number', $transactionNumber)->exists()) {
            throw ValidationException::withMessages(['transaction_number' => ['This transaction number has already been submitted for this payment method.']]);
        }
        $storedReceipt = $receipt;
        $extension = $receipt->getClientOriginalExtension();
        $temporary = null;
        if (str_starts_with((string) $receipt->getMimeType(), 'image/') && function_exists('imagecreatefromstring') && function_exists('imagejpeg')) {
            $image = @imagecreatefromstring((string) file_get_contents($receipt->getRealPath()));
            if ($image !== false) {
                $temporary = tempnam(sys_get_temp_dir(), 'billing-receipt-');
                if ($temporary !== false && imagejpeg($image, $temporary, 90)) {
                    $storedReceipt = new UploadedFile($temporary, 'receipt.jpg', 'image/jpeg', null, true);
                    $extension = 'jpg';
                }
                imagedestroy($image);
            }
        }
        $hash = hash_file('sha256', $storedReceipt->getRealPath());
        if (DB::table('billing_topup_requests')->where('receipt_hash', $hash)->exists()) {
            if ($temporary && is_file($temporary)) @unlink($temporary);
            throw ValidationException::withMessages(['receipt' => ['This receipt file has already been submitted.']]);
        }
        $reference = DB::transaction(function () use ($tenant): string {
            DB::table('billing_receipt_sequences')->insertOrIgnore(['series' => 'REQUEST', 'next_number' => 1]);
            $row = DB::table('billing_receipt_sequences')->where('series', 'REQUEST')->lockForUpdate()->first();
            DB::table('billing_receipt_sequences')->where('series', 'REQUEST')->update(['next_number' => $row->next_number + 1]);
            return 'TOPUP-'.str_pad((string) $row->next_number, 8, '0', STR_PAD_LEFT);
        });
        $path = $storedReceipt->storeAs('billing-receipts/'.$tenant->id, Str::uuid().'.'.$extension, 'local');
        if ($temporary && is_file($temporary)) @unlink($temporary);
        try {
            $id = DB::table('billing_topup_requests')->insertGetId([
                'tenant_id' => $tenant->id, 'reference' => $reference, 'method' => $data['method'], 'status' => 'pending',
                'claimed_amount' => $data['claimed_amount'], 'currency' => $wallet->currency,
                'transaction_number' => $transactionNumber, 'transferred_at' => $data['transferred_at'], 'receipt_path' => $path,
                'receipt_hash' => $hash, 'package_id' => $data['package_id'] ?? null, 'invoice_id' => $data['invoice_id'] ?? null,
                'ledger_idempotency_key' => 'topup-request:'.$reference, 'created_at' => now(), 'updated_at' => now(),
            ]);
        } catch (\Throwable $exception) {
            Storage::disk('local')->delete($path);
            throw $exception;
        }
        DB::table('billing_payment_audits')->insert(['actor_id' => $user->id, 'tenant_id' => $tenant->id, 'action' => 'topup_submitted', 'subject_type' => 'topup_request', 'subject_id' => (string) $id, 'data' => json_encode(['reference' => $reference], JSON_THROW_ON_ERROR), 'created_at' => now()]);
        DB::table('billing_alerts')->insert(['tenant_id' => $tenant->id, 'alert_type' => 'manual_topup_pending', 'severity' => 'info', 'message' => 'A tenant submitted a manual wallet top-up request.', 'details' => json_encode(['request_id' => $id, 'reference' => $reference], JSON_THROW_ON_ERROR), 'first_raised_at' => now(), 'last_raised_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::afterCommit(function () use ($tenant, $id, $reference): void {
            try {
                $emails = PlatformAdmin::query()->where('status', 'active')->with('user:id,email')->get()->pluck('user.email')->filter()->unique()->values()->all();
                if ($emails) Mail::raw("Manual billing top-up request {$reference} is pending review for tenant {$tenant->name}.", fn ($message) => $message->to($emails)->subject('Manual wallet top-up request'));
            } catch (\Throwable $exception) { report($exception); }
            try {
                $memberships = TenantUser::query()->where('tenant_id', $tenant->id)->where('status', 'active')->get()->filter(fn (TenantUser $membership) => $membership->roles()->whereIn('slug', ['tenant_owner','admin','tenant_admin'])->exists());
                foreach ($memberships as $membership) app(\App\Services\Notifications\NotificationService::class)->create($tenant, $membership, 'billing.topup.submitted', __('billing.topup_submitted_title'), __('billing.topup_submitted'), ['request_id' => $id, 'reference' => $reference], 'normal');
            } catch (\Throwable $exception) { report($exception); }
            foreach (DB::table('billing_topup_notification_webhooks')->where('enabled', true)->get() as $webhook) {
                try {
                    $request = Http::acceptJson()->asJson()->timeout(5);
                    if ($webhook->secret_encrypted) $request = $request->withToken(Crypt::decryptString($webhook->secret_encrypted));
                    $request->post(Crypt::decryptString($webhook->endpoint_encrypted), ['event' => 'billing.topup.pending', 'request_reference' => $reference, 'tenant' => ['id' => $tenant->id, 'name' => $tenant->name]]);
                } catch (\Throwable $exception) { report($exception); }
            }
        });
        return DB::table('billing_topup_requests')->find($id);
    }

    public function review(int $id, User $actor, string $decision, ?string $receivedAmount, ?string $reason): array
    {
        return DB::transaction(function () use ($id, $actor, $decision, $receivedAmount, $reason): array {
            $request = DB::table('billing_topup_requests')->where('id', $id)->lockForUpdate()->firstOrFail();
            if ($request->status !== 'pending') {
                if ($decision === 'approve' && $request->status === 'approved') {
                    $existing = DB::table('billing_wallet_transactions')->where('tenant_id', $request->tenant_id)->where('idempotency_key', $request->ledger_idempotency_key)->first();
                    if ($existing) return ['request' => $request, 'transaction' => $existing, 'already_applied' => true];
                }
                throw ValidationException::withMessages(['status' => ['This top-up request is no longer pending.']]);
            }
            if ($decision === 'reject') {
                if (trim((string) $reason) === '') throw ValidationException::withMessages(['reason' => ['A rejection reason is required.']]);
                DB::table('billing_topup_requests')->where('id', $id)->update(['status' => 'rejected', 'reviewed_by' => $actor->id, 'reviewed_at' => now(), 'review_reason' => trim($reason), 'updated_at' => now()]);
                DB::table('billing_alerts')->where('tenant_id', $request->tenant_id)->where('alert_type', 'manual_topup_pending')->where('details->request_id', $id)->whereNull('resolved_at')->update(['resolved_at' => now(), 'updated_at' => now()]);
                $this->audit($actor, $request, 'topup_rejected', ['reason' => trim($reason)]);
                DB::afterCommit(fn () => $this->notifyTenant($request->tenant_id, 'billing.topup.rejected', __('billing.topup_rejected_title'), __('billing.topup_rejected', ['reference' => $request->reference, 'reason' => trim($reason)]), ['request_id' => $id, 'reference' => $request->reference]));
                return ['request' => (object) array_merge((array) $request, ['status' => 'rejected']), 'transaction' => null, 'already_applied' => false];
            }
            if ($decision !== 'approve' || ! $receivedAmount) throw ValidationException::withMessages(['decision' => ['Invalid top-up review decision.']]);
            $tenant = Tenant::withoutGlobalScopes()->findOrFail($request->tenant_id);
            $creditAmount = $receivedAmount;
            $package = null;
            if ($request->package_id) {
                $package = DB::table('billing_topup_packages')->where('id', $request->package_id)->first();
                if (! $package || $package->currency !== $request->currency || bccomp((string) $receivedAmount, (string) $package->price, 2) !== 0) {
                    throw ValidationException::withMessages(['received_amount' => ['The received payment must match the selected package price.']]);
                }
                $creditAmount = (string) $package->credit_amount;
            }
            $invoice = null;
            $creditType = 'topup';
            $creditReason = 'Approved manual top-up; claimed '.$request->claimed_amount.' '.$request->currency.'.';
            if ($request->invoice_id) {
                $invoice = DB::table('billing_invoices')->where('id', $request->invoice_id)->where('tenant_id', $tenant->id)->lockForUpdate()->first();
                if (! $invoice || ! in_array($invoice->status, ['open','partial','overdue'], true) || bccomp($receivedAmount, bcsub((string) $invoice->total, (string) $invoice->paid_amount, 2), 2) > 0) {
                    throw ValidationException::withMessages(['invoice_id' => ['Invoice state changed or this payment exceeds the remaining amount.']]);
                }
                $package = null;
                $creditAmount = $receivedAmount;
                $creditType = 'invoice_payment';
                $creditReason = 'Approved partial invoice payment '.$invoice->number.'.';
            }
            $result = $this->wallets->credit($tenant, $creditAmount, $request->currency, $creditType, $request->ledger_idempotency_key, $request->reference, $creditReason, $actor, ['topup_request_id' => $id, 'claimed_amount' => $request->claimed_amount, 'received_amount' => $receivedAmount, 'transaction_number' => $request->transaction_number, 'package_id' => $package?->id, 'invoice_id' => $invoice?->id]);
            DB::table('billing_topup_requests')->where('id', $id)->update(['status' => 'approved', 'received_amount' => $receivedAmount, 'reviewed_by' => $actor->id, 'reviewed_at' => now(), 'updated_at' => now()]);
            DB::table('billing_alerts')->where('tenant_id', $request->tenant_id)->where('alert_type', 'manual_topup_pending')->where('details->request_id', $id)->whereNull('resolved_at')->update(['resolved_at' => now(), 'updated_at' => now()]);
            $this->receipts->issue($result['transaction'], 'manual', $actor->id);
            if ($invoice) {
                $paid = bcadd((string) $invoice->paid_amount, $receivedAmount, 2);
                $status = bccomp($paid, (string) $invoice->total, 2) >= 0 ? 'paid' : 'partial';
                DB::table('billing_invoices')->where('id', $invoice->id)->update(['paid_amount' => $paid, 'status' => $status, 'paid_at' => $status === 'paid' ? now() : null, 'updated_at' => now()]);
            }
            if ($package && bccomp((string) $package->bonus_amount, '0.00', 2) > 0) {
                $bonus = $this->wallets->credit($tenant, (string) $package->bonus_amount, $request->currency, 'topup', $request->ledger_idempotency_key.':bonus', $request->reference.'-BONUS', 'Prepaid package bonus credit.', $actor, ['topup_request_id' => $id, 'package_id' => $package->id, 'bonus' => true]);
                $this->receipts->issue($bonus['transaction'], 'package_bonus', $actor->id);
            }
            $this->audit($actor, $request, 'topup_approved', ['received_amount' => $receivedAmount, 'transaction_id' => $result['transaction']->id]);
            DB::afterCommit(fn () => $this->notifyTenant($request->tenant_id, 'billing.topup.approved', __('billing.topup_approved_title'), __('billing.topup_approved', ['reference' => $request->reference, 'amount' => $receivedAmount, 'currency' => $request->currency]), ['request_id' => $id, 'reference' => $request->reference, 'transaction_id' => $result['transaction']->id]));
            return ['request' => DB::table('billing_topup_requests')->find($id), ...$result];
        }, attempts: 3);
    }

    private function audit(User $actor, object $request, string $action, array $data): void
    {
        DB::table('billing_payment_audits')->insert(['actor_id' => $actor->id, 'tenant_id' => $request->tenant_id, 'action' => $action, 'subject_type' => 'topup_request', 'subject_id' => (string) $request->id, 'data' => json_encode($data, JSON_THROW_ON_ERROR), 'created_at' => now()]);
    }

    private function notifyTenant(int $tenantId, string $type, string $title, string $body, array $data): void
    {
        $previousTenant = app()->bound('currentTenant') ? app('currentTenant') : null;
        $tenant = Tenant::withoutGlobalScopes()->find($tenantId);
        if (! $tenant) return;
        app()->instance('currentTenant', $tenant);
        try {
            $memberships = TenantUser::query()->where('tenant_id', $tenant->id)->where('status', 'active')->get()->filter(fn (TenantUser $membership) => $membership->roles()->whereIn('slug', ['tenant_owner','admin','tenant_admin'])->exists());
            foreach ($memberships as $membership) app(\App\Services\Notifications\NotificationService::class)->create($tenant, $membership, $type, $title, $body, $data, 'normal');
        } catch (\Throwable $exception) { report($exception); }
        finally {
            if ($previousTenant) app()->instance('currentTenant', $previousTenant);
            else app()->forgetInstance('currentTenant');
        }
    }
}
