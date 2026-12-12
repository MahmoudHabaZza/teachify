<?php

namespace App\Services\Bunny\DTO;

final readonly class BunnyPullZoneUsage
{
    public function __construct(
        public int $pullZoneId,
        public string $monthlyUsage,
        public string $monthlyBandwidthUsedBytes,
    ) {}
}
