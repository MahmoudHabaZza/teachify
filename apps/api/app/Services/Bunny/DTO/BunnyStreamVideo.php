<?php

namespace App\Services\Bunny\DTO;

final readonly class BunnyStreamVideo
{
    public function __construct(
        public string $guid,
        public ?string $storageSizeBytes,
        public ?int $views,
        public ?int $averageWatchTimeSeconds,
        public ?int $totalWatchTimeSeconds,
        public array $payload,
    ) {}

    public static function fromArray(array $data): ?self
    {
        if (! isset($data['guid']) || ! is_string($data['guid'])) return null;
        return new self(
            $data['guid'], isset($data['storageSize']) ? (string) $data['storageSize'] : null,
            isset($data['views']) ? (int) $data['views'] : null,
            isset($data['averageWatchTime']) ? (int) $data['averageWatchTime'] : null,
            isset($data['totalWatchTime']) ? (int) $data['totalWatchTime'] : null,
            $data,
        );
    }
}
