<?php

namespace App\Services\Billing;

use App\Models\BunnyRawSnapshot;
use App\Models\Tenant;
use App\Services\Bunny\DTO\BunnyApiResponse;

class BunnyRawSnapshotWriter
{
    public function store(?Tenant $tenant, string $scope, BunnyApiResponse $response, ?string $fromUtc = null, ?string $toUtc = null): BunnyRawSnapshot
    {
        $decoded = json_decode($response->rawBody, true, 512, JSON_BIGINT_AS_STRING);

        return BunnyRawSnapshot::create([
            'tenant_id' => $tenant?->id,
            'scope' => $scope,
            'endpoint' => $response->endpoint,
            'request_params' => $response->requestParams,
            'range_from' => $fromUtc,
            'range_to' => $toUtc,
            'payload' => is_array($decoded) ? $this->redact($decoded) : ['_raw' => '[encrypted raw payload]'],
            'raw_body' => $response->rawBody,
            'payload_hash' => hash('sha256', $response->rawBody),
            'fetched_at' => now('UTC'),
            'http_status' => $response->status,
        ]);
    }

    private function redact(array $value): array
    {
        foreach ($value as $key => $item) {
            if (is_string($key) && in_array(strtolower($key), ['apikey', 'readonlyapikey', 'accesskey', 'secret'], true)) {
                $value[$key] = '[redacted; encrypted full payload retained]';
            } elseif (is_array($item)) {
                $value[$key] = $this->redact($item);
            }
        }
        return $value;
    }
}
