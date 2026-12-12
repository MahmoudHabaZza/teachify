<?php

namespace App\Services\Billing;

use App\Models\Tenant;
use App\Models\TenantBunnySetting;
use App\Services\Bunny\BunnyService;
use App\Services\Bunny\Exceptions\BunnyApiException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class TenantBunnyProvisioningService
{
    public function __construct(private readonly BunnyService $bunny) {}

    public function provision(Tenant $tenant, string $name, array $replicationRegions = []): TenantBunnySetting
    {
        if ($tenant->bunnySettings()->exists()) {
            throw ValidationException::withMessages(['tenant' => ['This tenant already has a Bunny Stream library.']]);
        }

        $created = $this->bunny->provisionLibrary($name, $replicationRegions);
        if (! $created->successful()) throw new BunnyApiException($created);
        $libraryId = $created->data['Id'] ?? null;
        $libraryKey = $created->data['ApiKey'] ?? null;
        if (! $libraryId || ! is_string($libraryKey) || $libraryKey === '') {
            throw new \RuntimeException('Bunny library creation response did not include its documented library ID and API key.');
        }

        $setting = DB::transaction(function () use ($tenant, $libraryId, $libraryKey): TenantBunnySetting {
            return TenantBunnySetting::create([
                'tenant_id' => $tenant->id,
                'library_id' => (string) $libraryId,
                'library_api_key' => $libraryKey,
                'stream_api_host' => config('billing.bunny.stream_host', 'video.bunnycdn.com'),
                'approved_premium_encoding' => false,
                'approved_transcribing' => false,
                'approved_enterprise_drm' => false,
                'enabled' => false,
            ]);
        });

        $disabled = $this->bunny->enforceFreeLibraryFeatures($libraryId);
        if (! $disabled->successful()) throw new BunnyApiException($disabled);

        $details = $this->bunny->getLibrary($setting);
        if (! $details->successful()) throw new BunnyApiException($details);
        $data = $details->data ?? [];
        $violations = [];
        if ((int) ($data['EncodingTier'] ?? -1) !== 0) $violations[] = 'premium_encoding_enabled_or_unknown';
        if (($data['EnableTranscribing'] ?? null) !== false) $violations[] = 'transcribing_enabled_or_unknown';
        if (($data['EnableDRM'] ?? null) !== false || (int) ($data['DrmVersion'] ?? 0) === 1) $violations[] = 'enterprise_drm_enabled_or_unknown';

        $setting->forceFill([
            'enabled' => $violations === [],
            'last_sync_status' => $violations === [] ? 'provisioned' : 'feature_violation',
            'last_sync_error' => $violations === [] ? null : implode(',', $violations),
        ])->save();

        if ($violations !== []) {
            throw ValidationException::withMessages([
                'library' => ['The Bunny library was created but did not report all prohibited billable features as disabled. It remains disabled pending review: '.implode(', ', $violations)],
            ]);
        }

        return $setting->refresh();
    }
}
