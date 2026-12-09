<?php

namespace App\Http\Controllers\Api\v1;

use App\Http\Controllers\Controller;
use App\Models\MediaAsset;
use App\Models\SeoSetting;
use App\Repositories\TenantRepository;
use App\Support\StudentFields;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PublicTenantController extends Controller
{
    public function __construct(
        private readonly TenantRepository $tenants,
    ) {}

    public function byDomain(Request $request): JsonResponse
    {
        $request->validate(['domain' => 'required|string|max:255']);

        $domain = $this->tenants->normalizeDomain($request->input('domain'));
        $tenant = $this->tenants->findByDomain($domain);

        // لو الدومين مالوش تينانت مسجّل (زي الدومين الرئيسي للمنصة
        // the-mechanist.com اللي غالباً مش موجود في tenant_domains)، نعمل
        // fallback للتينانت الأساسي للمنصة عشان الزائر اللي مش مسجّل دخوله
        // يقدر يحمّل ألوان المنصة والـ SEO اللي المدرس بيعدّلها في الإعدادات.
        // لو مفيش تينانت مهيّأ صراحةً وفي أكتر من تينانت مفعّل، منرجّعش حاجة
        // (نفضل 404 زي ما هو) عشان منكسرش السلوك متعدد التينانتات.
        if (! $tenant) {
            $tenant = $this->resolvePlatformTenant();
        }

        if (! $tenant) {
            return response()->json([
                'message' => 'Tenant not found for the given domain.',
            ], 404);
        }

        // Resolve the canonical registered domain: a `www.` alias must return
        // the same tenant and the tenant's original domain, never the alias.
        $domainRecord = $this->tenants->findDomainRecord($domain);
        $resolvedDomain = $domainRecord?->domain ?? $domain;

        $branding = $this->resolveBranding($tenant);

        return response()->json([
            'id' => $tenant->id,
            'name' => $tenant->name,
            'slug' => $tenant->slug,
            'domain' => $resolvedDomain,
            'status' => $tenant->status,
            'feature_flags' => [
                'has_instructors' => (bool) ($tenant->feature_flags['has_instructors'] ?? false),
                'has_blog' => (bool) ($tenant->feature_flags['has_blog'] ?? false),
                'has_services' => (bool) ($tenant->feature_flags['has_services'] ?? false),
                'has_wallet' => (bool) ($tenant->feature_flags['has_wallet'] ?? true),
                'has_regional_pricing' => (bool) ($tenant->feature_flags['has_regional_pricing'] ?? false),
                'has_projects' => (bool) ($tenant->feature_flags['has_projects'] ?? false),
                'has_educational_stages' => (bool) ($tenant->feature_flags['has_educational_stages'] ?? true),
                'has_educational_subjects' => (bool) ($tenant->feature_flags['has_educational_subjects'] ?? true),
            ],
            'branding' => $branding,
            'platform_branding' => $this->resolvePlatformBranding($tenant),
            'seo' => $this->resolveSeo($tenant),
            'auth' => $this->resolvePublicAuth($tenant),
            'student_fields' => StudentFields::resolve($tenant->id),
        ])->header('Cache-Control', 'no-store, no-cache, must-revalidate');
    }

    /**
     * Tenant-level SEO settings from the singleton `seo_settings` row.
     * The frontend merges these into its metadata (title template, description,
     * homepage title/description, organization profile, robots policy, sitemap
     * inclusion and default OG/Twitter images) so saved settings actually
     * surface in search-engine output.
     *
     * The public by-domain endpoint runs without tenant context, so the
     * tenant-scoped global scopes are bypassed and rows are filtered by the
     * resolved tenant id explicitly.
     *
     * @return array<string, mixed>|null
     */
    /**
     * Resolve the tenant that owns the platform branding when the requested
     * domain has no tenant_domains record: first the explicitly configured
     * platform tenant (PLATFORM_TENANT_ID), then — for single-tenant
     * installations — the only active tenant.
     */
    private function resolvePlatformTenant(): ?\App\Models\Tenant
    {
        if ($tenantId = config('platform.tenant_id')) {
            return $this->tenants->findById($tenantId);
        }

        $activeIds = \App\Models\Tenant::query()->where('status', 'active')->pluck('id');
        if ($activeIds->count() === 1) {
            return $this->tenants->findById($activeIds->first());
        }

        return null;
    }

    private function resolveSeo($tenant): ?array
    {
        $settings = SeoSetting::withoutGlobalScopes()
            ->where('tenant_id', $tenant->id)
            ->first();

        if ($settings === null) {
            return null;
        }

        $ogImage = $this->assetFor($settings->default_og_image_asset_id, (int) $tenant->id);
        $twitterImage = $this->assetFor($settings->default_twitter_image_asset_id, (int) $tenant->id);

        return [
            'description' => $settings->default_description,
            'titleTemplate' => $settings->default_title_template,
            'homepageTitle' => $settings->homepage_title,
            'homepageDescription' => $settings->homepage_description,
            'organizationName' => $settings->organization_name,
            'organizationDescription' => $settings->organization_description,
            'socialProfiles' => $settings->social_profiles ?? [],
            'robotsPolicy' => $settings->default_robots_policy,
            'sitemapIncludeDefault' => (bool) $settings->sitemap_include_default,
            'ogImage' => $ogImage !== null ? $this->assetUrl($ogImage) : null,
            'twitterImage' => $twitterImage !== null ? $this->assetUrl($twitterImage) : null,
            'googleVerification' => $settings->google_verification,
            'googleVerificationFile' => $settings->google_verification_file,
            'bingVerification' => $settings->bing_verification,
        ];
    }

    /**
     * Platform-level brand colors (the "platform colors" field). Resolved
     * per-tenant so anonymous visitors of a tenant's domain see that tenant's
     * own branding — never another tenant's.
     *
     * @return array<string, mixed>
     */
    private function resolvePlatformBranding($tenant): array
    {
        return (new \App\Services\Platform\PlatformBrandingService())->resolve($tenant->id);
    }

    private function assetFor(?int $assetId, int $tenantId): ?MediaAsset
    {
        if ($assetId === null) {
            return null;
        }

        return MediaAsset::withoutGlobalScopes()
            ->where('tenant_id', $tenantId)
            ->where('id', $assetId)
            ->first();
    }

    private function assetUrl(?MediaAsset $asset): ?string
    {
        if ($asset === null) {
            return null;
        }

        return $asset->cdn_url
            ?? $asset->thumbnail_url
            ?? $asset->preview_url
            ?? $asset->poster_url;
    }

    /**
     * @return array<string, mixed>
     */
    private function resolvePublicAuth($tenant): array
    {
        $cfg = (array) data_get($tenant->settings_json, 'google_auth', []);
        $clientId = trim((string) ($cfg['client_id'] ?? ''));
        $enabled = array_key_exists('is_enabled', $cfg) ? (bool) $cfg['is_enabled'] : $clientId !== '';

        if ($clientId === '') {
            $clientId = trim((string) config('services.google.client_id', ''));
            if ($clientId !== '') {
                $enabled = true;
            }
        }

        return [
            'google_client_id' => ($enabled && $clientId !== '') ? $clientId : null,
            'google_enabled' => $enabled && $clientId !== '',
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function resolveBranding($tenant): array
    {
        $setting = $tenant->settings()
            ->where('group', 'branding')
            ->first();

        $values = $setting?->values ?? [];

        return [
            'logo' => $values['logo'] ?? null,
            'favicon' => $values['favicon'] ?? null,
            'primaryColor' => $values['primary_color'] ?? null,
            'secondaryColor' => $values['secondary_color'] ?? null,
            'accentColor' => $values['accent_color'] ?? null,
            'font' => $values['font'] ?? (new \App\Services\Platform\PlatformBrandingService())->resolveFont($tenant->id),
            'darkLogo' => $values['dark_logo'] ?? null,
            'lightLogo' => $values['light_logo'] ?? null,
            'logoType' => $values['logo_type'] ?? null,
            'logoIcon' => $values['logo_icon'] ?? null,
            'logoImage' => $values['logo_image'] ?? null,
        ];
    }
}
