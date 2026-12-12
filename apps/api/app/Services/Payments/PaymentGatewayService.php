<?php

namespace App\Services\Payments;

use App\Models\Tenant;
use App\Models\TenantSetting;
use App\Services\Payments\Exceptions\PaymentGatewayException;
use Illuminate\Support\Facades\Crypt;

class PaymentGatewayService
{
    public const SETTINGS_GROUP = 'payment_gateway';

    public const PROVIDER = 'fawaterk';

    public const PROVIDERS = ['fawaterk', 'paypal', 'paymob'];

    /**
     * Resolve the tenant's gateway settings, migrating the legacy flat Fawaterk
     * settings in memory so existing tenant integrations keep working.
     *
     * @return array<string, mixed>
     */
    public function rawSettings(Tenant $tenant): array
    {
        $setting = TenantSetting::query()
            ->where('tenant_id', $tenant->id)
            ->where('group', self::SETTINGS_GROUP)
            ->first();

        $values = $setting?->values ?? [];
        if (! isset($values['gateways'])) {
            $values = [
                'gateways' => [
                    self::PROVIDER => [
                        'environment' => $values['environment'] ?? 'test',
                        'is_active' => $values['is_active'] ?? false,
                        'api_key' => $values['api_key'] ?? null,
                        'secret_key' => $values['secret_key'] ?? null,
                    ],
                    'paypal' => [],
                    'paymob' => [],
                ],
            ];
        }

        foreach (self::PROVIDERS as $provider) {
            $gateway = $values['gateways'][$provider] ?? [];
            if (! empty($gateway['credentials_encrypted'])) {
                foreach ([
                    'api_key',
                    'secret_key',
                    'client_id',
                    'client_secret',
                    'hmac_secret',
                    'public_key',
                ] as $key) {
                    if (isset($gateway[$key]) && $gateway[$key] !== '') {
                        $gateway[$key] = Crypt::decryptString((string) $gateway[$key]);
                    }
                }
                unset($gateway['credentials_encrypted']);
            }
            if (in_array($provider, ['paypal', 'paymob'], true)) {
                unset($gateway['currency'], $gateway['exchange_rate'], $gateway['exchange_rates']);
            }
            $values['gateways'][$provider] = $gateway;
        }

        return $values;
    }

    /**
     * Get one active gateway config for a tenant, or null when it is not usable.
     *
     * @return array<string, mixed>|null
     */
    public function config(Tenant $tenant, string $provider = self::PROVIDER, bool $requireActive = true): ?array
    {
        $settings = $this->rawSettings($tenant);
        $gateway = $settings['gateways'][$provider] ?? [];

        if ($requireActive && empty($gateway['is_active'])) {
            return null;
        }

        if ($provider === 'paypal') {
            if (empty($gateway['client_id'])
                || empty($gateway['client_secret'])) {
                return null;
            }

            return [
                'provider' => $provider,
                'environment' => $gateway['environment'] ?? 'test',
                'client_id' => (string) $gateway['client_id'],
                'client_secret' => (string) $gateway['client_secret'],
            ];
        }

        if ($provider === 'paymob') {
            $integrationIds = $this->paymobIntegrationIds($gateway);
            $hasUnifiedConfig = ! empty($gateway['secret_key'])
                && ! empty($gateway['public_key'])
                && ! empty($gateway['hmac_secret'])
                && $integrationIds !== [];
            $hasLegacyConfig = ! empty($gateway['api_key'])
                && ! empty($gateway['integration_id'])
                && ! empty($gateway['iframe_id'])
                && ! empty($gateway['hmac_secret']);

            if ($hasUnifiedConfig) {
                return [
                    'provider' => $provider,
                    'environment' => $gateway['environment'] ?? 'test',
                    'secret_key' => (string) $gateway['secret_key'],
                    'public_key' => (string) $gateway['public_key'],
                    'integration_ids' => $integrationIds,
                    'hmac_secret' => (string) $gateway['hmac_secret'],
                    'checkout_mode' => 'unified',
                ];
            }

            if ($hasLegacyConfig) {
                return [
                    'provider' => $provider,
                    'environment' => $gateway['environment'] ?? 'test',
                    'api_key' => (string) $gateway['api_key'],
                    'integration_id' => (int) $gateway['integration_id'],
                    'iframe_id' => (string) $gateway['iframe_id'],
                    'hmac_secret' => (string) $gateway['hmac_secret'],
                    'checkout_mode' => 'legacy',
                ];
            }

            return null;
        }

        $hasOAuthCredentials = ! empty($gateway['client_id']) && ! empty($gateway['client_secret']);
        if (empty($gateway['secret_key']) || (! $hasOAuthCredentials && empty($gateway['api_key']))) {
            return null;
        }

        return [
            'provider' => self::PROVIDER,
            'environment' => $gateway['environment'] ?? 'test',
            'client_id' => (string) ($gateway['client_id'] ?? ''),
            'client_secret' => (string) ($gateway['client_secret'] ?? ''),
            'api_key' => (string) ($gateway['api_key'] ?? ''),
            // Fawaterak v2 signs its callbacks with the same vendor API key.
            // Keep honoring an older separately stored value for compatibility.
            'secret_key' => (string) ($gateway['secret_key'] ?? ''),
        ];
    }

    /**
     * Require an active gateway config for a tenant.
     *
     * @return array<string, mixed>
     *
     * @throws PaymentGatewayException
     */
    public function requireConfig(
        Tenant $tenant,
        string $provider = self::PROVIDER,
        bool $requireActive = true,
    ): array {
        $config = $this->config($tenant, $provider, $requireActive);

        if (! $config) {
            throw new PaymentGatewayException('بوابة الدفع المختارة غير مفعّلة أو بيانات الاتصال غير مكتملة.');
        }

        return $config;
    }

    /**
     * Choose the requested active gateway, or the first active gateway.
     *
     * @throws PaymentGatewayException
     */
    public function resolveProvider(Tenant $tenant, ?string $requestedProvider = null): string
    {
        $activeProviders = array_values(array_filter(
            self::PROVIDERS,
            fn (string $provider): bool => $this->config($tenant, $provider) !== null,
        ));

        if ($requestedProvider !== null && in_array($requestedProvider, $activeProviders, true)) {
            return $requestedProvider;
        }

        if ($requestedProvider !== null) {
            throw new PaymentGatewayException('بوابة الدفع المختارة غير مفعّلة لهذه الأكاديمية.');
        }

        if ($activeProviders === []) {
            throw new PaymentGatewayException('لم يتم تفعيل أي بوابة دفع في إعدادات الأكاديمية بعد.');
        }

        return $activeProviders[0];
    }

    /**
     * Save one provider's settings without overwriting the other provider.
     *
     * @param  array<string, mixed>  $values
     * @return array<string, mixed>
     */
    public function save(Tenant $tenant, string $provider, array $values): array
    {
        $settings = $this->rawSettings($tenant);
        $existing = $settings['gateways'][$provider] ?? [];

        if ($provider === 'fawaterk'
            && ! empty($values['api_key'])
            && empty($values['client_id'])
            && ! array_key_exists('secret_key', $values)) {
            // The legacy field remains encrypted and synchronized for webhook
            // verification, but new setup only needs the vendor API key.
            $values['secret_key'] = $values['api_key'];
        }

        $credentialKeys = match ($provider) {
            'paypal' => ['client_id', 'client_secret'],
            'paymob' => ['api_key', 'secret_key', 'public_key', 'hmac_secret'],
            default => ['api_key', 'secret_key', 'client_id', 'client_secret'],
        };

        foreach ($credentialKeys as $key) {
            if (array_key_exists($key, $values) && ($values[$key] === null || trim((string) $values[$key]) === '')) {
                unset($values[$key]);
            }
        }

        $settings['gateways'][$provider] = array_merge($existing, $values);
        $persisted = $settings;

        foreach (self::PROVIDERS as $gatewayProvider) {
            $gateway = $persisted['gateways'][$gatewayProvider] ?? [];
            $keys = match ($gatewayProvider) {
                'paypal' => ['client_id', 'client_secret'],
                'paymob' => ['api_key', 'secret_key', 'public_key', 'hmac_secret'],
                default => ['api_key', 'secret_key', 'client_id', 'client_secret'],
            };

            foreach ($keys as $key) {
                if (! empty($gateway[$key])) {
                    $gateway[$key] = Crypt::encryptString((string) $gateway[$key]);
                }
            }

            $gateway['credentials_encrypted'] = true;
            $persisted['gateways'][$gatewayProvider] = $gateway;
        }

        TenantSetting::updateOrCreate(
            [
                'tenant_id' => $tenant->id,
                'group' => self::SETTINGS_GROUP,
            ],
            ['values' => $persisted],
        );

        return $this->publicPayload($settings);
    }

    /**
     * Masked settings safe for the frontend.
     *
     * @param  array<string, mixed>  $settings
     * @return array<string, mixed>
     */
    public function publicPayload(array $settings): array
    {
        $gateways = $settings['gateways'] ?? [];
        $fawaterk = $gateways['fawaterk'] ?? [];
        $paypal = $gateways['paypal'] ?? [];
        $paymob = $gateways['paymob'] ?? [];
        $paymobIntegrationIds = $this->paymobIntegrationIds($paymob);
        $paymobUnifiedReady = ! empty($paymob['secret_key'])
            && ! empty($paymob['public_key'])
            && ! empty($paymob['hmac_secret'])
            && $paymobIntegrationIds !== [];
        $paymobLegacyReady = ! empty($paymob['api_key'])
            && ! empty($paymob['integration_id'])
            && ! empty($paymob['iframe_id'])
            && ! empty($paymob['hmac_secret']);

        return [
            'fawaterk' => [
                'provider' => 'fawaterk',
                'environment' => $fawaterk['environment'] ?? 'test',
                'is_active' => (bool) (
                    ! empty($fawaterk['is_active'])
                    && ! empty($fawaterk['api_key'])
                ),
                'api_version' => ! empty($fawaterk['client_id']) && ! empty($fawaterk['client_secret']) ? 'v3' : 'v2',
                'api_key_masked' => $this->mask((string) ($fawaterk['api_key'] ?? '')),
                'has_api_key' => ! empty($fawaterk['api_key']),
                'client_id_masked' => $this->mask((string) ($fawaterk['client_id'] ?? '')),
                'has_client_id' => ! empty($fawaterk['client_id']),
                'has_client_secret' => ! empty($fawaterk['client_secret']),
                'has_secret_key' => ! empty($fawaterk['secret_key']),
            ],
            'paypal' => [
                'provider' => 'paypal',
                'environment' => $paypal['environment'] ?? 'test',
                'is_active' => (bool) (
                    ! empty($paypal['is_active'])
                    && ! empty($paypal['client_id'])
                    && ! empty($paypal['client_secret'])
                ),
                'client_id_masked' => $this->mask((string) ($paypal['client_id'] ?? '')),
                'has_client_id' => ! empty($paypal['client_id']),
                'has_client_secret' => ! empty($paypal['client_secret']),
            ],
            'paymob' => [
                'provider' => 'paymob',
                'environment' => $paymob['environment'] ?? 'test',
                'is_active' => (bool) (
                    ! empty($paymob['is_active'])
                    && ($paymobUnifiedReady || $paymobLegacyReady)
                ),
                'api_key_masked' => $this->mask((string) ($paymob['api_key'] ?? '')),
                'has_api_key' => ! empty($paymob['api_key']),
                'secret_key_masked' => $this->mask((string) ($paymob['secret_key'] ?? '')),
                'has_secret_key' => ! empty($paymob['secret_key']),
                'public_key_masked' => $this->mask((string) ($paymob['public_key'] ?? '')),
                'has_public_key' => ! empty($paymob['public_key']),
                'has_hmac_secret' => ! empty($paymob['hmac_secret']),
                'integration_id' => (string) ($paymob['integration_id'] ?? ''),
                'iframe_id' => (string) ($paymob['iframe_id'] ?? ''),
                'integration_ids' => $paymobIntegrationIds,
                'legacy_config' => $paymobLegacyReady && ! $paymobUnifiedReady,
            ],
        ];
    }

    /**
     * Public list used by checkout to show the tenant's enabled providers.
     *
     * @return list<string>
     */
    public function activeProviders(Tenant $tenant): array
    {
        return array_values(array_filter(
            self::PROVIDERS,
            fn (string $provider): bool => $this->config($tenant, $provider) !== null,
        ));
    }

    public function generateReference(): string
    {
        return 'WALLET-'.strtoupper(substr(bin2hex(random_bytes(8)), 0, 16));
    }

    private function mask(string $value): string
    {
        if ($value === '') {
            return '';
        }

        $length = strlen($value);
        if ($length <= 8) {
            return str_repeat('•', $length);
        }

        return substr($value, 0, 4).str_repeat('•', max(6, $length - 8)).substr($value, -4);
    }

    /** @return list<int> */
    private function paymobIntegrationIds(array $gateway): array
    {
        $raw = $gateway['integration_ids'] ?? $gateway['integration_id'] ?? [];
        $values = is_array($raw) ? $raw : [$raw];

        return array_values(array_unique(array_filter(
            array_map(static fn (mixed $id): int => filter_var($id, FILTER_VALIDATE_INT) ?: 0, $values),
            static fn (int $id): bool => $id > 0,
        )));
    }
}
