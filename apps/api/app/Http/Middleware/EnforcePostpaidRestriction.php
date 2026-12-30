<?php

namespace App\Http\Middleware;

use App\Services\Bunny\BunnyService;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

class EnforcePostpaidRestriction
{
    public function handle(Request $request, Closure $next, string $action): Response
    {
        $tenant = currentTenant();
        if (! $tenant) return $next($request);
        $billing = data_get($tenant->settings_json, 'billing', []);
        $walletRow = DB::table('billing_wallets')->where('tenant_id', $tenant->id)->first(['balance', 'currency']);
        $balance = $walletRow?->balance ?? '0.00';
        $currency = $walletRow?->currency ?? ($tenant->currency ?: 'EGP');
        $isBunnyPrepaid = $currency === 'USD' && DB::table('bunny_prepaid_allocations')->where('tenant_id', $tenant->id)->exists();
        $threshold = (string) ($billing['low_balance_threshold'] ?? ($isBunnyPrepaid ? config('billing.bunny_prepaid.low_balance_threshold_usd', '2.00') : '0.00'));
        if (bccomp($threshold, '0', 2) > 0 && bccomp((string) $balance, $threshold, 2) <= 0) {
            app(\App\Services\Billing\BillingAlertService::class)->raise($tenant->id, 'wallet_low_balance', null, 'Tenant wallet is at or below its configured low-balance threshold.', ['balance' => (string) $balance, 'threshold' => $threshold], 'warning');
        } else {
            app(\App\Services\Billing\BillingAlertService::class)->resolve($tenant->id, 'wallet_low_balance', null);
        }

        // A tenant with no wallet balance cannot upload new videos. The master
        // Bunny balance belongs to the platform, never to an individual tenant.
        $zeroPolicy = $isBunnyPrepaid
            ? (string) config('billing.bunny_prepaid.zero_balance_policy', 'block_both')
            : (string) ($billing['zero_balance_policy'] ?? config('billing.zero_balance_policy', 'block_uploads'));
        $zeroRestriction = null;
        $blockingPolicies = ['block_uploads', 'pause_playback', 'block_both', 'pause_bunny'];
        if (bccomp((string) $balance, '0', 2) <= 0 && in_array($zeroPolicy, $blockingPolicies, true)) {
            $zeroRestriction = $zeroPolicy;
        } elseif (bccomp((string) $balance, '0', 2) <= 0 && $zeroPolicy === 'grace') {
            $since = $billing['zero_balance_since'] ?? null;
            if (! $since) {
                $since = now('UTC')->toIso8601String();
                data_set($billing, 'zero_balance_since', $since);
                $tenantSettings = $tenant->settings_json ?? [];
                data_set($tenantSettings, 'billing', $billing);
                $tenant->forceFill(['settings_json' => $tenantSettings]);
                $tenant->save();
            }
            $graceDays = max(1, (int) ($billing['zero_balance_grace_days'] ?? 1));
            if (now('UTC')->greaterThanOrEqualTo(\Illuminate\Support\Carbon::parse($since)->addDays($graceDays))) {
                $zeroRestriction = (string) ($billing['zero_balance_grace_restriction'] ?? 'block_both');
            }
        } elseif (bccomp((string) $balance, '0', 2) > 0 && ! empty($billing['zero_balance_since'])) {
            $tenantSettings = $tenant->settings_json ?? [];
            data_forget($tenantSettings, 'billing.zero_balance_since');
            $tenant->forceFill(['settings_json' => $tenantSettings]);
            $tenant->save();
        }
        $blocksUpload = in_array($zeroRestriction, ['block_uploads', 'block_both', 'pause_bunny'], true);
        $blocksPlayback = in_array($zeroRestriction, ['pause_playback', 'block_both', 'pause_bunny'], true);
        if ($blocksUpload && $action === 'upload') {
            return response()->json(['message' => __($isBunnyPrepaid ? 'billing.bunny_prepaid_upload_blocked' : 'billing.zero_balance_upload_blocked')], 402);
        }
        if ($blocksPlayback && $action === 'playback') {
            return response()->json(['message' => __($isBunnyPrepaid ? 'billing.bunny_prepaid_playback_paused' : 'billing.zero_balance_playback_paused')], 402);
        }

        $restriction = (string) data_get($tenant->settings_json, 'billing.overdue_restriction', '');
        $overdueBlocksUpload = in_array($restriction, ['block_uploads', 'block_both', 'pause_bunny'], true);
        $overdueBlocksPlayback = in_array($restriction, ['pause_playback', 'block_both', 'pause_bunny'], true);
        if ($overdueBlocksUpload && $action === 'upload') return response()->json(['message' => __('billing.overdue_upload_blocked')], 402);
        if ($overdueBlocksPlayback && $action === 'playback') return response()->json(['message' => __('billing.overdue_playback_paused')], 402);

        // Uploads to Bunny require live hosting funds on the platform's master
        // account. Never let a tenant start an upload that Bunny would reject,
        // and never deduct a tenant wallet for a failed upload.
        if ($action === 'upload' && $this->bunnyHostingHasNoBalance()) {
            return response()->json(['message' => __('billing.bunny_hosting_no_balance')], 402);
        }

        return $next($request);
    }

    /**
     * Shared pre-flight upload check for the API endpoint so the UI can reject
     * an upload with the exact same authoritative reason as the middleware.
     */
    public function uploadBlockMessage(\App\Models\Tenant $tenant): ?string
    {
        $request = request();
        $response = $this->handle($request, fn () => response()->json(['ok' => true]), 'upload');

        return $response->getStatusCode() === 402
            ? (string) ($response->getData(true)['message'] ?? '')
            : null;
    }

    private function bunnyHostingHasNoBalance(): bool
    {
        $fetch = function (): float {
            $response = app(BunnyService::class)->accountBillingDetails();
            if (! $response->successful() || ! is_array($response->data)) {
                return -1.0;
            }
            return (float) ($response->data['Balance'] ?? 0);
        };

        try {
            $balance = Cache::remember('bunny.master_balance_usd', 30, $fetch);
        } catch (Throwable) {
            try {
                $balance = $fetch();
            } catch (Throwable) {
                return true;
            }
        }

        return $balance <= 0;
    }
}
