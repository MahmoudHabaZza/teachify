<?php

namespace App\Providers;

use App\Models\Category;
use App\Models\Course;
use App\Models\DiscussionPost;
use App\Models\DiscussionThread;
use App\Models\MediaAsset;
use App\Models\PlatformBunnySetting;
use App\Models\Tag;
use App\Policies\CategoryPolicy;
use App\Policies\CoursePolicy;
use App\Policies\DashboardPolicy;
use App\Policies\DiscussionPolicy;
use App\Policies\MediaLibraryPolicy;
use App\Policies\PermissionPolicy;
use App\Policies\PlatformBunnySettingPolicy;
use App\Policies\SettingsPolicy;
use App\Policies\StudentPolicy;
use App\Policies\TagPolicy;
use App\Repositories\PlatformBunnySettingRepository;
use App\Services\Audit\AuditLogService;
use App\Services\Billing\Gateways\PaymobPaymentGateway;
use App\Services\Billing\Gateways\PaymentGateway;
use App\Services\Media\MediaManager;
use App\Services\Media\Providers\BunnyStorageProvider;
use App\Services\Media\Providers\BunnyStreamProvider;
use App\Services\Media\Providers\LocalProvider;
use App\Services\Platform\PlatformBunnySettingService;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->singleton(MediaManager::class);
        $this->app->singleton(PlatformBunnySettingRepository::class);
        $this->app->singleton(PlatformBunnySettingService::class);
        $this->app->bind(PaymentGateway::class, PaymobPaymentGateway::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        app(MediaManager::class)->register('bunny', app(BunnyStorageProvider::class));
        app(MediaManager::class)->registerService('bunny', 'storage', app(BunnyStorageProvider::class));
        app(MediaManager::class)->registerService('bunny', 'stream', app(BunnyStreamProvider::class));
        app(MediaManager::class)->register('local', app(LocalProvider::class));
        app(MediaManager::class)->registerService('local', 'storage', app(LocalProvider::class));

        Gate::policy(Course::class, CoursePolicy::class);
        Gate::policy(Category::class, CategoryPolicy::class);
        Gate::policy(Tag::class, TagPolicy::class);
        Gate::policy(DiscussionThread::class, DiscussionPolicy::class);
        Gate::policy(DiscussionPost::class, DiscussionPolicy::class);
        Gate::policy(MediaAsset::class, MediaLibraryPolicy::class);
        Gate::policy(PlatformBunnySetting::class, PlatformBunnySettingPolicy::class);

        RateLimiter::for('api', function (Request $request) {
            return Limit::perMinute(300)->by($request->user()?->id ?: $request->ip());
        });

        // Dedicated limiter for tenant authentication. Allows 100 attempts per minute
        // per identifier+IP and 200 attempts per minute per IP, protecting against brute
        // force while avoiding accidental lockouts on typos or rapid retries.
        RateLimiter::for('tenant-login', function (Request $request) {
            $identifier = (string) ($request->input('email') ?? $request->input('phone') ?? '');
            $key = Str::transliterate(Str::lower($identifier).'|'.$request->ip());

            return [
                Limit::perMinute(100)->by($key),
                Limit::perMinute(200)->by($request->ip()),
            ];
        });

        // Platform administrators often share an office/VPN IP. Keep a firm
        // brute-force limit while allowing normal retries and shared networks.
        RateLimiter::for('platform-login', function (Request $request) {
            $identifier = (string) $request->input('email', '');
            $key = Str::transliterate(Str::lower($identifier).'|'.$request->ip());

            return [
                Limit::perMinute(30)->by($key),
                Limit::perMinute(60)->by($request->ip()),
            ];
        });

        // Dedicated limiter for token refresh calls. SPA tabs or concurrent requests
        // may refresh tokens; 60 requests/min accommodates healthy client lifecycle.
        RateLimiter::for('tenant-refresh', function (Request $request) {
            return Limit::perMinute(60)->by($request->user()?->id ?: $request->ip());
        });

        // Resumable chunk PUTs are exempt from the global api limiter (one
        // large upload can legitimately fire hundreds of chunks per minute),
        // but must not be unthrottled: this dedicated bucket allows ~10
        // chunks/second per user while still capping abuse. The key prefix
        // keeps its counter separate from the api limiter's.
        RateLimiter::for('resumable-upload', function (Request $request) {
            return Limit::perMinute(600)
                ->by('resumable:'.$request->user()?->id ?: $request->ip());
        });
    }
}
