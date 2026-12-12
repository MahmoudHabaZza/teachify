<?php

namespace App\Services\Billing;

use App\Models\BunnyRawSnapshot;
use App\Services\Bunny\DTO\BunnyApiResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class BunnyInvoiceCheckService
{
    /** @return array{id:int,reported_monthly_usage:string,invoice_amount:string,variance:string,currency:string,raw_snapshot_id:int} */
    public function check(string $period, int $pullZoneId, string $invoiceAmount, string $currency, ?int $actorId = null, ?string $notes = null): array
    {
        if ($period !== now('UTC')->format('Y-m')) {
            throw ValidationException::withMessages(['billing_period' => ['Bunny Billing Summary returns the current monthly cumulative value; a current response cannot verify a historical invoice period.']]);
        }
        if ($currency !== config('billing.currency', 'USD')) {
            throw ValidationException::withMessages(['currency' => ['Invoice currency must match the configured Bunny account billing currency.']]);
        }
        $snapshot = BunnyRawSnapshot::query()->whereNull('tenant_id')->where('scope', 'billing_summary')->orderByDesc('fetched_at')->first();
        if (! $snapshot) throw ValidationException::withMessages(['billing_period' => ['No account Billing Summary snapshot has been captured yet.']]);
        $reported = (new BunnyApiResponse($snapshot->endpoint, null, $snapshot->raw_body, $snapshot->http_status))->decimalForPullZone($pullZoneId);
        if ($reported === null) throw ValidationException::withMessages(['pull_zone_id' => ['The stored Bunny Billing Summary does not contain this Pull Zone.']]);
        $variance = bcsub($invoiceAmount, $reported, 8);
        $id = DB::table('bunny_invoice_checks')->insertGetId([
            'tenant_id' => null,
            'billing_period' => $period,
            'pull_zone_id' => $pullZoneId,
            'invoice_amount' => $invoiceAmount,
            'reported_monthly_usage' => $reported,
            'variance' => $variance,
            'data_quality' => 'exact',
            'currency' => $currency,
            'created_by' => $actorId,
            'notes' => $notes,
            'created_at' => now('UTC'),
            'updated_at' => now('UTC'),
        ]);
        return ['id' => $id, 'reported_monthly_usage' => $reported, 'invoice_amount' => $invoiceAmount, 'variance' => $variance, 'currency' => $currency, 'raw_snapshot_id' => $snapshot->id];
    }
}
