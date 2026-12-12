<?php

namespace App\Services\Bunny\DTO;

use UnexpectedValueException;

final readonly class BunnyLibraryDetails
{
    /** @param list<string> $replicationRegions */
    public function __construct(
        public int $id,
        public string $storageUsageBytes,
        public int $videoCount,
        public array $replicationRegions,
        public int $pullZoneId,
        public int $storageZoneId,
        public ?int $encodingTier,
        public ?bool $transcribingEnabled,
        public ?bool $drmEnabled,
        public ?int $drmVersion,
    ) {}

    public static function fromArray(array $data): self
    {
        foreach (['Id', 'StorageUsage', 'VideoCount', 'PullZoneId', 'StorageZoneId'] as $field) {
            if (! array_key_exists($field, $data) || ! is_numeric($data[$field])) throw new UnexpectedValueException("Bunny library response omitted documented field {$field}.");
        }
        return new self(
            (int) $data['Id'], (string) $data['StorageUsage'], (int) $data['VideoCount'],
            array_values(array_map('strval', is_array($data['ReplicationRegions'] ?? null) ? $data['ReplicationRegions'] : [])),
            (int) $data['PullZoneId'], (int) $data['StorageZoneId'],
            isset($data['EncodingTier']) ? (int) $data['EncodingTier'] : null,
            array_key_exists('EnableTranscribing', $data) ? (bool) $data['EnableTranscribing'] : null,
            array_key_exists('EnableDRM', $data) ? (bool) $data['EnableDRM'] : null,
            isset($data['DrmVersion']) ? (int) $data['DrmVersion'] : null,
        );
    }
}
