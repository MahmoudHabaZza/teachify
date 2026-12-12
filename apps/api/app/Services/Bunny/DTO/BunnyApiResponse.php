<?php

namespace App\Services\Bunny\DTO;

final readonly class BunnyApiResponse
{
    /** @param array<string, mixed>|list<mixed>|null $data */
    public function __construct(
        public string $endpoint,
        public array|null $data,
        public string $rawBody,
        public int $status,
        public array $requestParams = [],
    ) {}

    public function successful(): bool
    {
        return $this->status >= 200 && $this->status < 300;
    }

    public function decimal(array $path): ?string
    {
        $field = (string) end($path);
        if ($field === 'MonthlyUsage' && isset($path[1]) && is_int($path[1])) {
            $zoneId = (int) $path[1];
            $pattern = '/\{\s*"PullZoneId"\s*:\s*'.$zoneId.'\s*,\s*"MonthlyUsage"\s*:\s*(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/s';
        } else {
            $pattern = '/"'.preg_quote($field, '/').'"\s*:\s*(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/';
        }
        if (preg_match($pattern, $this->rawBody, $matches) === 1) {
            return $this->expandExponent($matches[1]);
        }

        $value = $this->data;
        foreach ($path as $key) {
            if (! is_array($value) || ! array_key_exists($key, $value)) return null;
            $value = $value[$key];
        }

        return is_int($value) ? (string) $value : (is_string($value) && is_numeric($value) ? $value : null);
    }

    public function decimalForPullZone(int $pullZoneId): ?string
    {
        $pattern = '/\{\s*"PullZoneId"\s*:\s*'.$pullZoneId.'\s*,\s*"MonthlyUsage"\s*:\s*(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/s';
        if (preg_match($pattern, $this->rawBody, $matches) !== 1) return null;
        return $this->expandExponent($matches[1]);
    }

    public function decimalField(string $field): ?string
    {
        $pattern = '/"'.preg_quote($field, '/').'"\s*:\s*(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/';
        if (preg_match($pattern, $this->rawBody, $matches) !== 1) return null;
        return $this->expandExponent($matches[1]);
    }

    /** @return list<BunnyPullZoneUsage> */
    public function billingSummaryRows(): array
    {
        $items = $this->data;
        if (is_array($items) && isset($items['items']) && is_array($items['items'])) $items = $items['items'];
        if (! is_array($items)) return [];
        $rows = [];
        foreach ($items as $item) {
            if (! is_array($item) || ! is_numeric($item['PullZoneId'] ?? null) || ! is_numeric($item['MonthlyBandwidthUsed'] ?? null)) continue;
            $zoneId = (int) $item['PullZoneId'];
            $monthlyUsage = $this->decimalForPullZone($zoneId);
            if ($monthlyUsage === null) continue;
            $rows[] = new BunnyPullZoneUsage($zoneId, $monthlyUsage, (string) $item['MonthlyBandwidthUsed']);
        }
        return $rows;
    }

    public function libraryDetails(): BunnyLibraryDetails
    {
        return BunnyLibraryDetails::fromArray($this->data ?? []);
    }

    /** @return list<BunnyStreamVideo> */
    public function streamVideos(): array
    {
        $items = $this->data['items'] ?? [];
        if (! is_array($items)) return [];
        return array_values(array_filter(array_map(static fn ($item) => is_array($item) ? BunnyStreamVideo::fromArray($item) : null, $items)));
    }

    public function statistics(): BunnyStatistics
    {
        return BunnyStatistics::fromArray($this->data ?? []);
    }

    private function expandExponent(string $value): string
    {
        if (! str_contains(strtolower($value), 'e')) return $value;
        if (! preg_match('/^([+-]?)(\d*)(?:\.(\d*))?[eE]([+-]?\d+)$/', $value, $parts)) return $value;
        $sign = $parts[1] === '-' ? '-' : '';
        $digits = ($parts[2] ?? '').($parts[3] ?? '');
        $point = strlen($parts[2] ?? '') + (int) $parts[4];
        $digits = ltrim($digits, '0');
        if ($digits === '') return '0';
        if ($point <= 0) return $sign.'0.'.str_repeat('0', min(100, -$point)).$digits;
        if ($point >= strlen($digits)) return $sign.$digits.str_repeat('0', min(100, $point - strlen($digits)));
        return $sign.substr($digits, 0, $point).'.'.substr($digits, $point);
    }
}
