<?php

namespace App\Console\Commands;

use App\Models\Tenant;
use App\Models\TenantUser;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;

class ProcessOverdueBillingInvoicesCommand extends Command
{
    protected $signature = 'billing:process-overdue-invoices';
    protected $description = 'Raise overdue invoice reminders and apply configured upload or playback restrictions.';

    public function handle(): int
    {
        $invoices = DB::table('billing_invoices')->whereIn('status', ['open','partial','overdue'])->where('due_at', '<', now())->get();
        foreach ($invoices as $invoice) {
            $notification = DB::transaction(function () use ($invoice): ?object {
                $locked = DB::table('billing_invoices')->where('id', $invoice->id)->lockForUpdate()->first();
                if (! $locked || ! in_array($locked->status, ['open','partial','overdue'], true) || now()->lessThanOrEqualTo($locked->due_at)) return null;
                if ($locked->status !== 'overdue') DB::table('billing_invoices')->where('id', $locked->id)->update(['status' => 'overdue', 'updated_at' => now()]);
                $settings = DB::table('billing_postpaid_settings')->where('tenant_id', $locked->tenant_id)->first();
                $policy = $settings?->restriction_policy ?: 'warn';
                $tenant = Tenant::withoutGlobalScopes()->find($locked->tenant_id);
                if ($tenant && in_array($policy, ['block_uploads','pause_playback'], true)) {
                    $config = $tenant->settings_json ?: [];
                    data_set($config, 'billing.overdue_restriction', $policy);
                    $tenant->forceFill(['settings_json' => $config])->save();
                }
                $action = 'reminder:'.now('UTC')->format('Ymd');
                $inserted = DB::table('billing_overdue_events')->insertOrIgnore(['invoice_id' => $locked->id, 'action' => $action, 'created_at' => now()]);
                DB::table('billing_alerts')->updateOrInsert(
                    ['tenant_id' => $locked->tenant_id, 'alert_type' => 'postpaid_invoice_overdue', 'billing_period' => $locked->billing_period, 'resolved_at' => null],
                    ['severity' => $policy === 'warn' ? 'warning' : 'critical', 'message' => 'A postpaid invoice is overdue.', 'details' => json_encode(['invoice_id' => $locked->id, 'invoice_number' => $locked->number, 'policy' => $policy, 'outstanding' => bcsub((string) $locked->total, (string) $locked->paid_amount, 2)], JSON_THROW_ON_ERROR), 'first_raised_at' => now(), 'last_raised_at' => now(), 'created_at' => now(), 'updated_at' => now()],
                );
                return $inserted ? (object) ['tenant_id' => $locked->tenant_id, 'invoice_id' => $locked->id, 'number' => $locked->number, 'amount' => bcsub((string) $locked->total, (string) $locked->paid_amount, 2)] : null;
            }, attempts: 3);
            if ($notification) $this->notifyTenant($notification);
        }

        foreach (Tenant::withoutGlobalScopes()->whereNotNull('settings_json')->get() as $tenant) {
            $stillOverdue = DB::table('billing_invoices')->where('tenant_id', $tenant->id)->where('status', 'overdue')->exists();
            if (! $stillOverdue && data_get($tenant->settings_json, 'billing.overdue_restriction')) {
                $settings = $tenant->settings_json; data_forget($settings, 'billing.overdue_restriction');
                $tenant->forceFill(['settings_json' => $settings])->save();
                DB::table('billing_alerts')->where('tenant_id', $tenant->id)->where('alert_type', 'postpaid_invoice_overdue')->whereNull('resolved_at')->update(['resolved_at' => now(), 'updated_at' => now()]);
            }
        }
        return self::SUCCESS;
    }

    private function notifyTenant(object $reminder): void
    {
        $tenant = Tenant::withoutGlobalScopes()->find($reminder->tenant_id);
        if (! $tenant) return;
        $previousTenant = app()->bound('currentTenant') ? app('currentTenant') : null;
        app()->instance('currentTenant', $tenant);
        try {
            $memberships = TenantUser::query()->where('tenant_id', $tenant->id)->where('status', 'active')->get()->filter(fn (TenantUser $membership) => $membership->roles()->whereIn('slug', ['tenant_owner','admin','tenant_admin'])->exists());
            $emails = $memberships->map(fn (TenantUser $membership) => $membership->user?->email)->filter()->unique()->values()->all();
            if ($emails) Mail::raw(__('billing.invoice_overdue', ['number' => $reminder->number, 'amount' => $reminder->amount]), fn ($message) => $message->to($emails)->subject(__('billing.invoice_overdue_title')));
            foreach ($memberships as $membership) app(\App\Services\Notifications\NotificationService::class)->create($tenant, $membership, 'billing.invoice.overdue', __('billing.invoice_overdue_title'), __('billing.invoice_overdue', ['number' => $reminder->number, 'amount' => $reminder->amount]), ['invoice_id' => $reminder->invoice_id, 'invoice_number' => $reminder->number], 'high');
        } catch (\Throwable $exception) { report($exception); }
        finally {
            if ($previousTenant) app()->instance('currentTenant', $previousTenant);
            else app()->forgetInstance('currentTenant');
        }
    }
}
