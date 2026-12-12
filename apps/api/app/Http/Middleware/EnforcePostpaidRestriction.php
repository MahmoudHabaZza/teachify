<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

class EnforcePostpaidRestriction
{
    public function handle(Request $request, Closure $next, string $action): Response
    {
        $tenant = currentTenant();
        if (! $tenant) return $next($request);
        $billing = data_get($tenant->settings_json, 'billing', []);
        $balance = DB::table('billing_wallets')->where('tenant_id', $tenant->id)->value('balance') ?? '0.00';
        $threshold = (string) ($billing['low_balance_threshold'] ?? '0.00');
        if (bccomp($threshold, '0', 2) > 0 && bccomp((string) $balance, $threshold, 2) <= 0) {
            app(\App\Services\Billing\BillingAlertService::class)->raise($tenant->id, 'wallet_low_balance', null, 'Tenant wallet is at or below its configured low-balance threshold.', ['balance' => (string) $balance, 'threshold' => $threshold], 'warning');
        } else {
            app(\App\Services\Billing\BillingAlertService::class)->resolve($tenant->id, 'wallet_low_balance', null);
        }

        $zeroPolicy = (string) ($billing['zero_balance_policy'] ?? 'warn_only');
        $zeroRestriction = null;
        if (bccomp((string) $balance, '0', 2) <= 0 && in_array($zeroPolicy, ['block_uploads', 'pause_playback'], true)) {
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
                $zeroRestriction = $billing['zero_balance_grace_restriction'] ?? 'block_uploads';
            }
        } elseif (bccomp((string) $balance, '0', 2) > 0 && ! empty($billing['zero_balance_since'])) {
            $tenantSettings = $tenant->settings_json ?? [];
            data_forget($tenantSettings, 'billing.zero_balance_since');
            $tenant->forceFill(['settings_json' => $tenantSettings]);
            $tenant->save();
        }
        if ($zeroRestriction === 'block_uploads' && $action === 'upload') return response()->json(['message' => __('billing.zero_balance_upload_blocked')], 402);
        if ($zeroRestriction === 'pause_playback' && $action === 'playback') return response()->json(['message' => __('billing.zero_balance_playback_paused')], 402);

        $restriction = data_get($tenant->settings_json, 'billing.overdue_restriction');
        if ($restriction === 'block_uploads' && $action === 'upload') return response()->json(['message' => __('billing.overdue_upload_blocked')], 402);
        if ($restriction === 'pause_playback' && $action === 'playback') return response()->json(['message' => __('billing.overdue_playback_paused')], 402);
        return $next($request);
    }
}
