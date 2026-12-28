<?php

namespace App\Services\Billing;

use App\Models\Notification;
use App\Models\Tenant;
use App\Models\TenantUser;
use App\Services\Notifications\NotificationService;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Keeps tenant-facing alerts and in-app notifications in sync with the live
 * prepaid Bunny allocation. Alerts are deduplicated by state transition so a
 * tenant is warned before running out, told when service is paused, and
 * notified once credit has been restored.
 */
class BunnyPrepaidNotificationService
{
    public function __construct(
        private readonly BillingAlertService $alerts,
        private readonly NotificationService $notifications,
    ) {}

    public function thresholdUsd(Tenant $tenant): string
    {
        $configured = data_get($tenant->settings_json, 'billing.bunny_low_balance_threshold');
        if ($configured === null || ! is_numeric($configured) || (float) $configured < 0) {
            $configured = config('billing.bunny_prepaid.low_balance_threshold_usd', '2.00');
        }
        return number_format(round((float) $configured, 2), 2, '.', '');
    }

    /**
     * @return array{state:'healthy'|'low'|'exhausted',threshold_usd:string,notified:int}
     */
    public function syncState(Tenant $tenant, string $remainingUsd, string $shortfallUsd = '0.00'): array
    {
        $remaining = round((float) $remainingUsd, 2);
        $threshold = $this->thresholdUsd($tenant);
        $exhausted = $remaining <= 0;
        $low = ! $exhausted && $remaining <= (float) $threshold;

        $existingExhausted = $this->activeAlert($tenant->id, 'bunny_prepaid_exhausted');
        $existingLow = $this->activeAlert($tenant->id, 'bunny_prepaid_low_balance');
        $hasAllocation = DB::table('bunny_prepaid_allocations')->where('tenant_id', $tenant->id)->exists();

        if (! $hasAllocation && $existingExhausted === null && $existingLow === null) {
            return ['state' => 'unfunded', 'threshold_usd' => $threshold, 'notified' => 0];
        }

        $state = 'healthy';
        $type = null;
        $title = '';
        $body = '';
        $priority = 'normal';
        $notify = false;

        if ($exhausted) {
            $state = 'exhausted';
            $this->alerts->raise(
                $tenant->id,
                'bunny_prepaid_exhausted',
                null,
                'Bunny prepaid balance is exhausted; playback and uploads are paused until credit is allocated.',
                ['remaining_usd' => number_format($remaining, 2, '.', ''), 'shortfall_usd' => $shortfallUsd, 'threshold_usd' => $threshold],
                'critical',
            );
            $this->alerts->resolve($tenant->id, 'bunny_prepaid_low_balance', null);
            $notify = $existingExhausted === null;
            $type = 'bunny.wallet.exhausted';
            $title = 'رصيد Bunny المخصص انتهى — الخدمة متوقفة';
            $body = 'رصيدك المخصص لا يكفي لتشغيل أو رفع الفيديوهات على Bunny'
                .((float) $shortfallUsd > 0 ? ' (المستحق غير المغطى: $'.number_format((float) $shortfallUsd, 2, '.', '').')' : '')
                .'. تواصل مع إدارة المنصة لشحن رصيد جديد.';
            $priority = 'critical';
        } elseif ($low) {
            $state = 'low';
            $this->alerts->raise(
                $tenant->id,
                'bunny_prepaid_low_balance',
                null,
                'Bunny prepaid balance is at or below the low-balance threshold.',
                ['remaining_usd' => number_format($remaining, 2, '.', ''), 'threshold_usd' => $threshold],
                'warning',
            );
            $this->alerts->resolve($tenant->id, 'bunny_prepaid_exhausted', null);
            $notify = $existingLow === null;
            $type = 'bunny.wallet.low_balance';
            $title = 'رصيد Bunny المخصص قرب ينفد';
            $body = 'متبقي $'.number_format($remaining, 2, '.', '').' فقط (حد التنبيه $'.$threshold.'). يرجى شحن الرصيد قبل توقف الخدمة.';
            $priority = 'high';
        } else {
            $this->alerts->resolve($tenant->id, 'bunny_prepaid_exhausted', null);
            $this->alerts->resolve($tenant->id, 'bunny_prepaid_low_balance', null);
            if ($existingExhausted !== null || $existingLow !== null) {
                $type = 'bunny.wallet.recharged';
                $title = 'تم شحن رصيد Bunny المخصص';
                $body = 'رصيدك الحالي $'.number_format($remaining, 2, '.', '').' وخدمة الفيديو تعمل بشكل طبيعي.';
                $priority = 'normal';
                $notify = true;
            }
        }

        $sent = 0;
        if ($notify && $type !== null) {
            $dedupe = $type === 'bunny.wallet.recharged'
                ? 'recovery:'.($existingExhausted->first_raised_at ?? $existingLow->first_raised_at)
                : $type.':'.now('UTC')->toDateString();
            $sent = $this->sendToOwners($tenant, $type, $title, $body, $priority, [
                'remaining_usd' => number_format($remaining, 2, '.', ''),
                'threshold_usd' => $threshold,
                'shortfall_usd' => $shortfallUsd,
                'service_state' => $state,
                'dedupe_key' => $dedupe,
            ]);
        }

        return ['state' => $state, 'threshold_usd' => $threshold, 'notified' => $sent];
    }

    private function activeAlert(int $tenantId, string $type): ?object
    {
        return DB::table('billing_alerts')
            ->where('tenant_id', $tenantId)->where('alert_type', $type)->whereNull('resolved_at')->first();
    }

    private function sendToOwners(Tenant $tenant, string $type, string $title, string $body, string $priority, array $data): int
    {
        try {
            $recipients = TenantUser::query()
                ->where('tenant_id', $tenant->id)->where('status', 'active')->get()
                ->filter(fn (TenantUser $member) => $member->roles()->whereIn('slug', ['tenant_owner', 'admin', 'tenant_admin'])->exists());
            $sent = 0;
            foreach ($recipients as $recipient) {
                $existing = Notification::withoutGlobalScopes()
                    ->where('tenant_id', $tenant->id)
                    ->where('tenant_user_id', $recipient->id)
                    ->where('type', $type)->get();
                if ($existing->contains(fn (Notification $n): bool => data_get($n->data, 'dedupe_key') === $data['dedupe_key'])) {
                    continue;
                }
                $this->notifications->create($tenant, $recipient, $type, $title, $body, $data, $priority);
                $sent++;
            }
            return $sent;
        } catch (Throwable $exception) {
            report($exception);
            return 0;
        }
    }
}
