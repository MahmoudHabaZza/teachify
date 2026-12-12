<?php

namespace App\Services\Bunny\DTO;

final readonly class BunnyStatistics
{
    public function __construct(public array $viewsChart, public array $watchTimeChart, public array $payload) {}

    public static function fromArray(array $data): self
    {
        return new self(
            is_array($data['viewsChart'] ?? null) ? $data['viewsChart'] : [],
            is_array($data['watchTimeChart'] ?? null) ? $data['watchTimeChart'] : [],
            $data,
        );
    }
}
