<?php

namespace App\Services\Bunny;

use App\Models\PlatformBunnySetting;
use App\Models\TenantBunnySetting;
use App\Services\Bunny\DTO\BunnyApiResponse;
use App\Services\Bunny\Exceptions\BunnyTransportException;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;
use Throwable;

/** All Bunny calls are server-side, uncached, and retain exact raw response bodies. */
class BunnyService
{
    public function getLibrary(TenantBunnySetting $setting): BunnyApiResponse
    {
        return $this->core($setting, 'GET', "/videolibrary/{$setting->library_id}");
    }

    public function listVideos(TenantBunnySetting $setting, int $page = 1, int $itemsPerPage = 1000): BunnyApiResponse
    {
        return $this->stream($setting, 'GET', "/library/{$setting->library_id}/videos", [
            'page' => $page,
            'itemsPerPage' => min(1000, max(10, $itemsPerPage)),
        ]);
    }

    public function getVideo(TenantBunnySetting $setting, string $videoGuid): BunnyApiResponse
    {
        return $this->stream($setting, 'GET', "/library/{$setting->library_id}/videos/".rawurlencode($videoGuid));
    }

    public function videoStorage(TenantBunnySetting $setting, string $videoGuid): BunnyApiResponse
    {
        return $this->stream($setting, 'GET', "/library/{$setting->library_id}/videos/".rawurlencode($videoGuid).'/storage');
    }

    public function libraryStatistics(TenantBunnySetting $setting, string $fromUtc, string $toUtc): BunnyApiResponse
    {
        // Bunny Stream statistics expects "hourly" to be "true" or omitted;
        // PHP's boolean false is serialized as "0" and rejected with HTTP 400.
        return $this->stream($setting, 'GET', "/library/{$setting->library_id}/statistics", [
            'dateFrom' => $fromUtc,
            'dateTo' => $toUtc,
        ]);
    }

    public function videoStatistics(TenantBunnySetting $setting, string $videoGuid, string $fromUtc, string $toUtc): BunnyApiResponse
    {
        return $this->stream($setting, 'GET', "/library/{$setting->library_id}/statistics", [
            'dateFrom' => $fromUtc,
            'dateTo' => $toUtc,
            'videoGuid' => $videoGuid,
        ]);
    }

    public function billingSummary(): BunnyApiResponse
    {
        return $this->billingRequest('GET', '/billing/summary');
    }

    public function pullZoneStatistics(int $pullZoneId, string $fromUtc, string $toUtc): BunnyApiResponse
    {
        $params = [
            'dateFrom' => $fromUtc,
            'dateTo' => $toUtc,
            'pullZone' => $pullZoneId,
            'loadBandwidthUsed' => true,
            'loadGeographicTrafficDistribution' => true,
        ];
        // The Billing scoped API key is forbidden from /statistics (403 scopedApiKey.forbidden);
        // the full-access API key is required for historical bandwidth statistics.
        $response = $this->coreRequest('GET', '/statistics', $params);
        if ($response->successful()) return $response;
        try {
            $fallback = $this->billingRequest('GET', '/statistics', $params);
            return $fallback->successful() ? $fallback : $response;
        } catch (Throwable) {
            return $response;
        }
    }

    public function storageZoneStatistics(int $storageZoneId, string $fromUtc, string $toUtc): BunnyApiResponse
    {
        return $this->billingRequest('GET', "/storagezone/{$storageZoneId}/statistics", [
            'dateFrom' => $fromUtc,
            'dateTo' => $toUtc,
        ]);
    }

    public function accountBillingDetails(): BunnyApiResponse
    {
        return $this->billingRequest('GET', '/billing');
    }

    /** Create a tenant library with only the documented free encoding features enabled. */
    public function provisionLibrary(string $name, array $replicationRegions = []): BunnyApiResponse
    {
        return $this->coreRequest('POST', '/videolibrary', [], [
            'Name' => $name,
            'ReplicationRegions' => array_values($replicationRegions),
            'EncodingTier' => 0,
            'EnableTranscribing' => false,
            'EnableTranscribingTitleGeneration' => false,
            'EnableTranscribingDescriptionGeneration' => false,
            'EnableTranscribingChaptersGeneration' => false,
            'EnableTranscribingMomentsGeneration' => false,
        ]);
    }

    /** Official Core POST /videolibrary/{id} settings update. */
    public function enforceFreeLibraryFeatures(string|int $libraryId): BunnyApiResponse
    {
        return $this->coreRequest('POST', '/videolibrary/'.rawurlencode((string) $libraryId), [], [
            'EncodingTier' => 0,
            'EnableTranscribing' => false,
            'EnableTranscribingTitleGeneration' => false,
            'EnableTranscribingDescriptionGeneration' => false,
            'EnableTranscribingChaptersGeneration' => false,
            'EnableTranscribingMomentsGeneration' => false,
            'EnableDRM' => false,
            'DrmVersion' => 0,
        ]);
    }

    public function transcribingStatistics(TenantBunnySetting $setting, string $fromUtc, string $toUtc): BunnyApiResponse
    {
        return $this->core($setting, 'GET', "/videolibrary/{$setting->library_id}/transcribing/statistics", [
            'dateFrom' => $fromUtc,
            'dateTo' => $toUtc,
        ]);
    }

    public function drmStatistics(TenantBunnySetting $setting, string $fromUtc, string $toUtc): BunnyApiResponse
    {
        return $this->core($setting, 'GET', "/videolibrary/{$setting->library_id}/drm/statistics", [
            'dateFrom' => $fromUtc,
            'dateTo' => $toUtc,
        ]);
    }

    private function core(?TenantBunnySetting $tenantSetting, string $method, string $path, array $params = []): BunnyApiResponse
    {
        return $this->coreRequest($method, $path, $params);
    }

    private function coreRequest(string $method, string $path, array $params = [], array $body = []): BunnyApiResponse
    {
        $centralKey = PlatformBunnySetting::active()?->api_key;
        $key = $centralKey ?: config('services.bunny.api_key');
        if (! is_string($key) || $key === '') {
            throw new BunnyTransportException('The central Bunny API key is not configured.');
        }

        return $this->request('https://api.bunny.net', $method, $path, $key, $params, $body);
    }

    private function billingRequest(string $method, string $path, array $params = [], array $body = []): BunnyApiResponse
    {
        $settings = PlatformBunnySetting::active();
        $key = $settings?->billing_api_key;
        if (! is_string($key) || $key === '') {
            throw new BunnyTransportException('The Bunny Billing API key is not configured. Add a key with Billing.Read scope in the platform settings.');
        }

        return $this->request('https://api.bunny.net', $method, $path, $key, $params, $body);
    }

    private function stream(TenantBunnySetting $setting, string $method, string $path, array $params = []): BunnyApiResponse
    {
        $host = trim($setting->stream_api_host);
        if (! preg_match('/^[a-z0-9.-]+$/i', $host)) {
            throw new BunnyTransportException('The configured Bunny Stream API host is invalid.');
        }
        if (! $setting->library_api_key) {
            throw new BunnyTransportException('The tenant Bunny Stream library API key is missing.');
        }

        return $this->request('https://'.$host, $method, $path, $setting->library_api_key, $params);
    }

    private function request(string $baseUrl, string $method, string $path, string $key, array $params, array $body = []): BunnyApiResponse
    {
        $endpoint = $baseUrl.$path;
        $attempts = max(1, (int) config('billing.bunny.max_attempts', 4));
        $lastException = null;

        for ($attempt = 1; $attempt <= $attempts; $attempt++) {
            try {
                $request = Http::baseUrl($baseUrl)
                    ->acceptJson()
                    ->withHeader('AccessKey', $key)
                    ->connectTimeout((int) config('billing.bunny.connect_timeout', 5))
                    ->timeout((int) config('billing.bunny.timeout', 20));
                $options = ['query' => $params];
                if ($body !== []) $options['json'] = $body;
                $response = $request->send($method, $path, $options);

                if (($response->status() === 429 || $response->serverError()) && $attempt < $attempts) {
                    $retryAfter = $response->header('Retry-After');
                    $delayMs = is_numeric($retryAfter)
                        ? min(30_000, max(0, (int) $retryAfter * 1000))
                        : min(8_000, (int) config('billing.bunny.backoff_base_ms', 250) * (2 ** ($attempt - 1)));
                    usleep($delayMs * 1000);
                    continue;
                }

                $raw = $response->body();
                $data = json_decode($raw, true, 512, JSON_BIGINT_AS_STRING);
                return new BunnyApiResponse($endpoint, is_array($data) ? $data : null, $raw, $response->status(), $params + ($body !== [] ? ['_request_body' => $body] : []));
            } catch (ConnectionException $exception) {
                $lastException = $exception;
                if ($attempt < $attempts) {
                    usleep(min(8_000, (int) config('billing.bunny.backoff_base_ms', 250) * (2 ** ($attempt - 1))) * 1000);
                    continue;
                }
            } catch (Throwable $exception) {
                throw new BunnyTransportException('The Bunny request failed before a response was received.', previous: $exception);
            }
        }

        throw new BunnyTransportException('The Bunny request exhausted its retry attempts.', previous: $lastException);
    }
}
