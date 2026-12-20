<?php

namespace Tests\Feature;

use App\Models\BunnyRawSnapshot;
use App\Models\ChargePreview;
use App\Models\PricingVersion;
use App\Models\PlatformAdmin;
use App\Models\PlatformBunnySetting;
use App\Models\ReconciliationRun;
use App\Models\Tenant;
use App\Models\TenantBunnySetting;
use App\Models\User;
use App\Models\UsageSnapshot;
use App\Services\Billing\BillingAlertService;
use App\Services\Billing\BillingChargePreviewService;
use App\Services\Billing\BillingMoneyCalculator;
use App\Services\Billing\BillingRuntimeSettingService;
use App\Services\Billing\BillingWalletService;
use App\Services\Billing\BillingStoragePricingService;
use App\Services\Billing\BunnyRawSnapshotWriter;
use App\Services\Billing\BunnyUsageDeriver;
use App\Services\Billing\BunnyReconciliationService;
use App\Services\Billing\BunnyTenantSyncService;
use App\Services\Billing\BunnyInvoiceCheckService;
use App\Services\Bunny\DTO\BunnyApiResponse;
use App\Services\Bunny\BunnyService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Carbon\CarbonImmutable;
use Tests\TestCase;

class BunnyUsagePhase2Test extends TestCase
{
    use RefreshDatabase;

    public function test_rounding_uses_decimal_strings_and_half_up_rule(): void
    {
        $calculator = app(BillingMoneyCalculator::class);
        $this->assertSame('1.36', $calculator->multiply('1.2345', '1', '10', 2));
        $this->assertSame('2.35', $calculator->roundHalfUp('2.345', 2));
        $this->assertSame('-2.35', $calculator->roundHalfUp('-2.345', 2));
    }

    public function test_exact_decimal_parser_handles_scientific_notation_without_float_conversion(): void
    {
        $response = new BunnyApiResponse('https://api.bunny.net/billing/summary', null, '[{"PullZoneId":101,"MonthlyUsage":1.2345e-7}]', 200);
        $this->assertSame('0.00000012345', $response->decimalForPullZone(101));
        $this->assertNull($response->decimalForPullZone(202));
    }

    public function test_documented_bunny_summary_and_stream_list_routes_use_the_expected_keys_and_response_shapes(): void
    {
        config(['services.bunny.api_key' => 'central-test-key']);
        // Create platform Bunny settings with billing API key for billingSummary()
        PlatformBunnySetting::create([
            'storage_zone_name' => 'test-zone',
            'storage_zone_password' => 'test-password',
            'storage_zone_region' => 'de',
            'library_id' => 'test-lib',
            'api_key' => 'central-test-key',
            'stream_api_key' => 'stream-test-key',
            'billing_api_key' => 'billing-test-key',
            'enabled' => true,
            'connection_status' => 'connected',
        ]);
        
        $summaryFixture = file_get_contents(base_path('tests/Fixtures/bunny/billing_summary.contract.json'));
        $videosFixture = file_get_contents(base_path('tests/Fixtures/bunny/videos.contract.json'));
        Http::fake([
            'https://api.bunny.net/billing/summary' => Http::response($summaryFixture, 200),
            'https://video.bunnycdn.com/library/909/videos*' => Http::response($videosFixture, 200),
        ]);
        $setting = TenantBunnySetting::create(['tenant_id' => Tenant::factory()->create()->id, 'library_id' => '909', 'library_api_key' => 'library-test-key', 'stream_api_host' => 'video.bunnycdn.com']);
        $summary = app(BunnyService::class)->billingSummary();
        $videos = app(BunnyService::class)->listVideos($setting, 1);

        $this->assertTrue($summary->successful());
        $this->assertSame(101, $summary->data[0]['PullZoneId']);
        $this->assertSame(2, $videos->data['totalItems']);
        Http::assertSent(fn ($request) => str_ends_with($request->url(), '/billing/summary') && $request->hasHeader('AccessKey', 'billing-test-key'));
        Http::assertSent(fn ($request) => str_contains($request->url(), '/library/909/videos') && $request->hasHeader('AccessKey', 'library-test-key'));
    }

    public function test_provisioning_enforces_only_documented_free_and_disabled_paid_library_settings(): void
    {
        config(['services.bunny.api_key' => 'central-test-key']);
        Http::fake(['https://api.bunny.net/videolibrary/909' => Http::response('{}', 200)]);
        $response = app(BunnyService::class)->enforceFreeLibraryFeatures(909);
        $this->assertTrue($response->successful());
        Http::assertSent(fn ($request) => $request->method() === 'POST'
            && str_ends_with($request->url(), '/videolibrary/909')
            && $request['EncodingTier'] === 0
            && $request['EnableTranscribing'] === false
            && $request['EnableDRM'] === false
            && $request['DrmVersion'] === 0);
    }

    public function test_feature_guard_alerts_on_unapproved_paid_feature_and_resolves_it_without_disabling_sync(): void
    {
        config(['services.bunny.api_key' => 'central-test-key']);
        $tenant = Tenant::factory()->create();
        $setting = TenantBunnySetting::create(['tenant_id' => $tenant->id, 'library_id' => '909', 'library_api_key' => 'library-key', 'stream_api_host' => 'video.bunnycdn.com', 'enabled' => true]);
        $payload = ['Id' => 909, 'StorageUsage' => 1000, 'VideoCount' => 1, 'ReplicationRegions' => [], 'PullZoneId' => 101, 'StorageZoneId' => 303, 'EncodingTier' => 0, 'EnableTranscribing' => false, 'EnableDRM' => true, 'DrmVersion' => 1];
        Http::fake(['https://api.bunny.net/videolibrary/909' => Http::sequence()->push($payload)->push($payload)->push(array_merge($payload, ['EnableDRM' => false, 'DrmVersion' => 0]))]);
        $service = app(BunnyTenantSyncService::class);

        $this->assertTrue($service->auditLibraryFeatures($setting));
        $this->assertTrue($service->auditLibraryFeatures($setting));
        $this->assertSame(1, DB::table('bunny_feature_violations')->where('tenant_id', $tenant->id)->where('feature', 'enterprise_drm')->whereNull('resolved_at')->count());
        $this->assertTrue($setting->fresh()->enabled);
        $this->assertFalse($service->auditLibraryFeatures($setting));
        $this->assertSame(0, DB::table('bunny_feature_violations')->where('tenant_id', $tenant->id)->whereNull('resolved_at')->count());
    }

    public function test_raw_snapshot_payload_redacts_keys_and_encrypts_the_exact_raw_body(): void
    {
        $raw = '{"Id":909,"ApiKey":"secret-value","StorageUsage":1000}';
        $snapshot = app(BunnyRawSnapshotWriter::class)->store(null, 'library_details', new BunnyApiResponse('/videolibrary/909', json_decode($raw, true), $raw, 200));
        $this->assertSame('[redacted; encrypted full payload retained]', $snapshot->payload['ApiKey']);
        $this->assertSame($raw, $snapshot->raw_body);
        $this->assertNotSame($raw, DB::table('bunny_raw_snapshots')->where('id', $snapshot->id)->value('raw_body'));
        $this->assertSame(hash('sha256', $raw), $snapshot->payload_hash);
    }

    public function test_raw_snapshot_database_guards_reject_update_and_delete(): void
    {
        $snapshot = $this->summarySnapshot(101, '1.25');
        try {
            DB::table('bunny_raw_snapshots')->where('id', $snapshot->id)->update(['http_status' => 500]);
            $this->fail('Raw snapshot database guard allowed an UPDATE.');
        } catch (QueryException) {
            $this->assertDatabaseHas('bunny_raw_snapshots', ['id' => $snapshot->id, 'http_status' => 200]);
        }
        try {
            DB::table('bunny_raw_snapshots')->where('id', $snapshot->id)->delete();
            $this->fail('Raw snapshot database guard allowed a DELETE.');
        } catch (QueryException) {
            $this->assertDatabaseHas('bunny_raw_snapshots', ['id' => $snapshot->id, 'http_status' => 200]);
        }
    }

    public function test_storage_pricing_modes_default_hold_and_opt_in_approximation_is_delta_idempotent(): void
    {
        $tenant=Tenant::factory()->create(['currency'=>'USD']);
        DB::table('billing_runtime_settings')->insert([
            ['tenant_id'=>null,'tenant_scope_id'=>0,'key'=>'charging_mode','value'=>'live','created_at'=>now(),'updated_at'=>now()],
            ['tenant_id'=>$tenant->id,'tenant_scope_id'=>$tenant->id,'key'=>'storage_pricing_mode','value'=>'held','created_at'=>now(),'updated_at'=>now()],
        ]);
        $setting=TenantBunnySetting::withoutGlobalScopes()->create(['tenant_id'=>$tenant->id,'library_id'=>'storage-'.$tenant->id,'library_api_key'=>'encrypted-key','enabled'=>true,'last_synced_at'=>now(),'last_sync_status'=>'success']);
        $snapshot=BunnyRawSnapshot::withoutGlobalScopes()->create(['tenant_id'=>$tenant->id,'scope'=>'library_details','endpoint'=>'/videolibrary/1','request_params'=>[],'payload'=>['StorageUsage'=>'1073741824'],'raw_body'=>'{"StorageUsage":1073741824}','payload_hash'=>hash('sha256','{"StorageUsage":1073741824}'),'fetched_at'=>now('UTC'),'http_status'=>200]);
        $period=now('UTC')->format('Y-m');
        $held=app(BillingStoragePricingService::class)->preview($tenant,$setting,$snapshot,$period,null,true);
        $this->assertSame('held',$held->status); $this->assertNull($held->amount); $this->assertSame('storage_pricing_mode_held',$held->hold_reason);

        DB::table('billing_runtime_settings')->where('tenant_scope_id',$tenant->id)->where('key','storage_pricing_mode')->update(['value'=>'library_storage_usage']);
        DB::table('pricing_versions')->insert(['tenant_id'=>null,'metric'=>'storage','unit_price'=>'2.000000000000','markup_percent'=>'0.000000','currency'=>'USD','unit'=>'GiB-month','effective_from'=>now('UTC')->startOfMonth(),'effective_to'=>null,'created_by'=>null,'meta'=>json_encode(['basis'=>'opt-in approximate storage price']),'created_at'=>now(),'updated_at'=>now()]);
        app(BillingWalletService::class)->credit($tenant,'10.00','USD','topup','storage-test-fund','STORAGE-FUND','Fund storage pricing test.');
        $first=app(BillingStoragePricingService::class)->preview($tenant,$setting,$snapshot,$period,null,true);
        $balanceAfterFirst=app(BillingWalletService::class)->wallet($tenant)->balance;
        $this->assertSame('estimated',$first->amount_data_quality);
        $this->assertSame(1,bccomp((string)$first->amount,'0.00',2));
        app(BillingStoragePricingService::class)->preview($tenant,$setting,$snapshot,$period,null,true);
        $this->assertSame(0,bccomp((string)$balanceAfterFirst,(string)app(BillingWalletService::class)->wallet($tenant)->balance,2));
        $this->assertSame(1,DB::table('billing_wallet_transactions')->where('tenant_id',$tenant->id)->where('type','usage_charge')->where('meta->metric','storage')->count());

        DB::table('billing_runtime_settings')->where('tenant_scope_id',$tenant->id)->where('key','storage_pricing_mode')->update(['value'=>'bundled_in_bandwidth']);
        $bundled=app(BillingStoragePricingService::class)->preview($tenant,$setting,$snapshot,$period,null,true);
        $this->assertSame('bundled',$bundled->status); $this->assertSame(0,bccomp((string)$bundled->amount,'0.00',2));
        $this->assertSame(0,bccomp((string)$balanceAfterFirst,(string)app(BillingWalletService::class)->wallet($tenant)->balance,2));
    }

    public function test_library_and_video_storage_reconcile_with_an_explicit_remainder(): void
    {
        $tenant = Tenant::factory()->create();
        $writer = app(BunnyRawSnapshotWriter::class);
        $deriver = app(BunnyUsageDeriver::class);
        $libraryRaw = file_get_contents(base_path('tests/Fixtures/bunny/library_details.contract.json'));
        $videosRaw = file_get_contents(base_path('tests/Fixtures/bunny/videos.contract.json'));
        $library = $writer->store($tenant, 'library_details', new BunnyApiResponse('/videolibrary/909', json_decode($libraryRaw, true), $libraryRaw, 200));
        $videos = $writer->store($tenant, 'video_list', new BunnyApiResponse('/library/909/videos', json_decode($videosRaw, true), $videosRaw, 200));
        $deriver->fromSnapshot($tenant, $library);
        $deriver->fromSnapshot($tenant, $videos);
        $deriver->reconcileVideoStorage($tenant, $library, $videos);

        $rows = UsageSnapshot::withoutGlobalScopes()->where('tenant_id', $tenant->id)->where('metric', 'storage')->get()->keyBy('subject_type');
        $this->assertSame('200.00000000', (string) UsageSnapshot::withoutGlobalScopes()->where('tenant_id', $tenant->id)->where('subject_type', 'video')->where('subject_id', 'video-a')->value('value'));
        $this->assertSame('300.00000000', (string) UsageSnapshot::withoutGlobalScopes()->where('tenant_id', $tenant->id)->where('subject_type', 'video')->where('subject_id', 'video-b')->value('value'));
        $this->assertSame('500.00000000', (string) $rows['unallocated']->value);
        $videoTotal = bcadd((string) UsageSnapshot::withoutGlobalScopes()->where('tenant_id', $tenant->id)->where('subject_type', 'video')->sum('value'), (string) $rows['unallocated']->value, 8);
        $this->assertSame('1000.00000000', $videoTotal);
        $this->assertSame('exact', $rows['unallocated']->data_quality);
    }

    public function test_documented_video_storage_response_derives_exact_informational_rendition_sizes(): void
    {
        $tenant = Tenant::factory()->create();
        $raw = file_get_contents(base_path('tests/Fixtures/bunny/video_storage.contract.json'));
        $snapshot = app(BunnyRawSnapshotWriter::class)->store($tenant, 'video_storage', new BunnyApiResponse('https://video.bunnycdn.com/library/909/videos/video-a/storage', json_decode($raw, true), $raw, 200));
        app(BunnyUsageDeriver::class)->fromSnapshot($tenant, $snapshot);
        $rows = UsageSnapshot::withoutGlobalScopes()->where('tenant_id', $tenant->id)->where('metric', 'video_rendition_storage')->get();
        $this->assertSame(7, $rows->count());
        $this->assertSame(['exact'], $rows->pluck('data_quality')->unique()->all());
        $this->assertDatabaseHas('usage_snapshots', ['tenant_id' => $tenant->id, 'subject_id' => 'video-a|1080p|h264', 'value' => '512']);
    }

    public function test_estimated_per_video_bandwidth_and_unallocated_line_reconcile_to_exact_pull_zone_total(): void
    {
        $tenant = Tenant::factory()->create();
        $writer = app(BunnyRawSnapshotWriter::class);
        $deriver = app(BunnyUsageDeriver::class);
        $date = now('UTC')->toDateString();
        $bandwidthRaw = json_encode(['BandwidthUsedChart' => [$date => 1000], 'GeoTrafficDistribution' => []], JSON_THROW_ON_ERROR);
        $bandwidth = $writer->store($tenant, 'pull_zone_statistics', new BunnyApiResponse('/statistics', json_decode($bandwidthRaw, true), $bandwidthRaw, 200));
        $deriver->fromSnapshot($tenant, $bandwidth);
        foreach (['video-a' => 1, 'video-b' => 2] as $guid => $views) {
            $videoRaw = json_encode(['viewsChart' => [$date => $views], 'watchTimeChart' => []], JSON_THROW_ON_ERROR);
            $videoStats = $writer->store($tenant, 'video_statistics', new BunnyApiResponse('/library/909/statistics', json_decode($videoRaw, true), $videoRaw, 200, ['videoGuid' => $guid]));
            $deriver->fromSnapshot($tenant, $videoStats);
        }
        $deriver->allocateEstimatedVideoBandwidth($tenant, CarbonImmutable::now('UTC')->startOfDay(), CarbonImmutable::now('UTC'));

        $estimated = UsageSnapshot::withoutGlobalScopes()->where('tenant_id', $tenant->id)->whereIn('metric', ['bandwidth_estimated', 'bandwidth_unallocated'])->get();
        $this->assertSame(3, $estimated->count());
        $this->assertSame(['estimated'], $estimated->pluck('data_quality')->unique()->all());
        $sum = '0';
        foreach ($estimated as $row) $sum = bcadd($sum, (string) $row->value, 0);
        $this->assertSame('1000', $sum);
    }

    public function test_shadow_mode_stores_expected_amount_without_creating_or_changing_wallet(): void
    {
        $tenant = Tenant::factory()->create(['currency' => 'USD']);
        $setting = TenantBunnySetting::create(['tenant_id' => $tenant->id, 'library_id' => '909', 'library_api_key' => 'test-key', 'enabled' => true, 'last_synced_at' => now('UTC')]);
        $summary = $this->summarySnapshot(101, '1.25');
        $library = $this->librarySnapshot($tenant);
        $this->addPricing($tenant, '10');
        ReconciliationRun::create(['scope' => 'daily', 'billing_period' => now('UTC')->format('Y-m'), 'status' => 'reconciled', 'ran_at' => now('UTC')]);
        app(BillingRuntimeSettingService::class)->put('charging_mode', 'shadow', User::factory()->create()->id);

        $preview = app(BillingChargePreviewService::class)->previewCurrentPeriod($tenant, $setting, $library, $summary, ['PullZoneId' => 101], []);
        $this->assertSame('1.38000000', $preview->amount);
        $this->assertSame('shadow', $preview->status);
        $this->assertSame('estimated', $preview->data_quality);
        $this->assertSame('exact', $preview->units_data_quality);
        $this->assertSame('estimated', $preview->amount_data_quality);
        $this->assertDatabaseCount('billing_wallets', 0);
        $this->assertSame(0, DB::table('billing_wallet_transactions')->where('type', 'usage_charge')->count());
    }

    public function test_period_hold_releases_and_delta_charging_never_recharges_the_cumulative_total(): void
    {
        $tenant = Tenant::factory()->create(['currency' => 'USD']);
        $setting = TenantBunnySetting::create(['tenant_id' => $tenant->id, 'library_id' => '909', 'library_api_key' => 'test-key', 'enabled' => true, 'last_synced_at' => now('UTC')]);
        $summary = $this->summarySnapshot(101, '1.25');
        $library = $this->librarySnapshot($tenant);
        $this->addPricing($tenant, '10');
        $service = app(BillingChargePreviewService::class);
        app(BillingWalletService::class)->credit($tenant, '5.00', 'USD', 'topup', 'delta-test-seed', 'DELTA-TEST-SEED', 'Fund delta charging test wallet.');
        $held = $service->previewCurrentPeriod($tenant, $setting, $library, $summary, ['PullZoneId' => 101], []);
        $this->assertSame('period_not_reconciled', $held->hold_reason);
        $this->assertSame(0, DB::table('billing_wallet_transactions')->where('type', 'usage_charge')->count());

        ReconciliationRun::create(['scope' => 'daily', 'billing_period' => now('UTC')->format('Y-m'), 'status' => 'reconciled', 'ran_at' => now('UTC')]);
        app(BillingRuntimeSettingService::class)->put('charging_mode', 'live', User::factory()->create()->id);
        $charged = $service->previewCurrentPeriod($tenant, $setting, $library, $summary, ['PullZoneId' => 101], []);
        $this->assertSame('charged', $charged->status);
        $this->assertSame('1.38000000', $charged->amount);
        $this->assertSame('-1.38', (string) DB::table('billing_wallet_transactions')->where('type', 'usage_charge')->value('amount'));

        $service->previewCurrentPeriod($tenant, $setting, $library, $summary, ['PullZoneId' => 101], []);
        $this->assertSame(1, DB::table('billing_wallet_transactions')->where('type', 'usage_charge')->count());

        $laterSummary = $this->summarySnapshot(101, '2.50');
        $delta = $service->previewCurrentPeriod($tenant, $setting, $library, $laterSummary, ['PullZoneId' => 101], []);
        $this->assertSame('2.75000000', $delta->amount);
        $this->assertSame(2, DB::table('billing_wallet_transactions')->where('type', 'usage_charge')->count());
        $this->assertSame('-1.37', (string) DB::table('billing_wallet_transactions')->where('type', 'usage_charge')->orderBy('id')->skip(1)->value('amount'));

        $correctedSummary = $this->summarySnapshot(101, '2.00');
        $correction = $service->previewCurrentPeriod($tenant, $setting, $library, $correctedSummary, ['PullZoneId' => 101], []);
        $this->assertSame('adjusted', $correction->status);
        $this->assertSame('2.20000000', $correction->amount);
        $this->assertSame('0.55', bcadd((string) DB::table('billing_wallet_transactions')->where('type', 'adjustment')->value('amount'), '0', 2));
    }

    public function test_account_reconciliation_holds_when_any_bunny_pull_zone_is_not_assigned_to_a_tenant(): void
    {
        $tenant = Tenant::factory()->create();
        TenantBunnySetting::create(['tenant_id' => $tenant->id, 'library_id' => '909', 'library_api_key' => 'library-key', 'stream_api_host' => 'video.bunnycdn.com', 'enabled' => true]);
        $this->librarySnapshot($tenant);
        $summaryRaw = file_get_contents(base_path('tests/Fixtures/bunny/billing_summary.contract.json'));
        app(BunnyRawSnapshotWriter::class)->store(null, 'billing_summary', new BunnyApiResponse('https://api.bunny.net/billing/summary', json_decode($summaryRaw, true), $summaryRaw, 200));
        $accountRaw = '{"ThisMonthCharges":9.62,"MonthlyBandwidthUsed":1111111110,"MonthlyChargesEUTraffic":9.1245,"MonthlyChargesUSTraffic":0,"MonthlyChargesASIATraffic":0,"MonthlyChargesAFTraffic":0,"MonthlyChargesSATraffic":0,"MonthlyChargesStorage":0.5}';
        app(BunnyRawSnapshotWriter::class)->store(null, 'account_billing_details', new BunnyApiResponse('https://api.bunny.net/billing', json_decode($accountRaw, true), $accountRaw, 200));

        $run = app(BunnyReconciliationService::class)->runDaily();
        $this->assertSame('held', $run->status);
        $this->assertSame('-987654321.00000000', $run->bandwidth_variance_bytes);
        $this->assertContains('account_pull_zone_amount_variance_exceeds_tolerance', $run->details['missing_or_stale']);
        $this->assertDatabaseHas('billing_alerts', ['alert_type' => 'account_reconciliation_failed', 'severity' => 'critical']);
    }

    public function test_reconciliation_matches_all_configured_tenant_pull_zones_to_account_totals(): void
    {
        foreach ([101, 202] as $zoneId) {
            $tenant = Tenant::factory()->create();
            TenantBunnySetting::create(['tenant_id' => $tenant->id, 'library_id' => 'lib-'.$zoneId, 'library_api_key' => 'library-key', 'stream_api_host' => 'video.bunnycdn.com', 'enabled' => true]);
            $raw = '{"Id":'.$zoneId.',"StorageUsage":1000,"PullZoneId":'.$zoneId.',"StorageZoneId":303,"EncodingTier":0,"EnableTranscribing":false,"EnableDRM":false,"DrmVersion":0}';
            app(BunnyRawSnapshotWriter::class)->store($tenant, 'library_details', new BunnyApiResponse('https://api.bunny.net/videolibrary/'.$zoneId, json_decode($raw, true), $raw, 200));
        }
        $summaryRaw = file_get_contents(base_path('tests/Fixtures/bunny/billing_summary.contract.json'));
        app(BunnyRawSnapshotWriter::class)->store(null, 'billing_summary', new BunnyApiResponse('https://api.bunny.net/billing/summary', json_decode($summaryRaw, true), $summaryRaw, 200));
        $accountRaw = '{"ThisMonthCharges":9.62,"MonthlyBandwidthUsed":1111111110,"MonthlyChargesEUTraffic":9.1245,"MonthlyChargesUSTraffic":0,"MonthlyChargesASIATraffic":0,"MonthlyChargesAFTraffic":0,"MonthlyChargesSATraffic":0,"MonthlyChargesStorage":0.5}';
        app(BunnyRawSnapshotWriter::class)->store(null, 'account_billing_details', new BunnyApiResponse('https://api.bunny.net/billing', json_decode($accountRaw, true), $accountRaw, 200));

        $run = app(BunnyReconciliationService::class)->runDaily();
        $this->assertSame('reconciled', $run->status);
        $this->assertSame('0', bcadd($run->bandwidth_variance_bytes, '0', 0));
        $this->assertSame('0.00000000', $run->amount_variance);
        $this->assertSame(0, DB::table('billing_alerts')->where('alert_type', 'account_reconciliation_failed')->whereNull('resolved_at')->count());
    }

    public function test_adjustment_appends_a_correction_without_editing_the_original_charge(): void
    {
        $tenant = Tenant::factory()->create(['currency' => 'USD']);
        $snapshot = $this->summarySnapshot(101, '3');
        $wallets = app(BillingWalletService::class);
        $wallets->wallet($tenant);
        $wallets->credit($tenant, '5.00', 'USD', 'topup', 'seed-for-charge', 'SEED-FOR-CHARGE', 'Starting balance for usage charge test.');
        $wallets->chargeUsage($tenant, '3.00', 'USD', 'charge-one', 'CHARGE-ONE', $snapshot->id, ['billing_period' => '2026-12', 'metric' => 'bandwidth']);
        $wallets->adjustment($tenant, '0.25', 'USD', 'correction-one', 'ADJUST-ONE', $snapshot->id, 'Bunny corrected the source amount', ['prior_amount' => '3.00', 'corrected_amount' => '3.25']);
        $rows = DB::table('billing_wallet_transactions')->whereIn('type', ['usage_charge', 'adjustment'])->orderBy('id')->get();
        $this->assertSame('usage_charge', $rows[0]->type);
        $this->assertSame(-3, (int) $rows[0]->amount);
        $this->assertSame('adjustment', $rows[1]->type);
        $this->assertSame('0.25', bcadd((string) $rows[1]->amount, '0', 2));
    }

    public function test_platform_bunny_usage_endpoint_requires_platform_admin_authentication(): void
    {
        $this->getJson('/api/platform/bunny-usage')->assertUnauthorized();
    }

    public function test_tenant_user_cannot_read_super_admin_bunny_usage_aggregates(): void
    {
        $tenant = Tenant::factory()->create();
        $user = User::factory()->create();
        \App\Models\TenantUser::factory()->create(['tenant_id' => $tenant->id, 'user_id' => $user->id]);
        $snapshot = $this->summarySnapshot(101, '1.25');
        $this->actingAs($user)->getJson('/api/platform/bunny-usage')->assertForbidden();
        $this->getJson('/api/platform/bunny-usage/snapshots/'.$snapshot->id)->assertForbidden();
    }

    public function test_calculation_evidence_endpoint_redacts_secrets_but_preserves_exact_raw_amount_text(): void
    {
        $user = User::factory()->create();
        PlatformAdmin::factory()->create(['user_id' => $user->id]);
        $raw = '[{"PullZoneId":101,"MonthlyUsage":1.234567891,"ApiKey":"never-expose-this"}]';
        $snapshot = app(BunnyRawSnapshotWriter::class)->store(null, 'billing_summary', new BunnyApiResponse('/billing/summary', json_decode($raw, true), $raw, 200));

        $this->actingAs($user)->getJson('/api/platform/bunny-usage/snapshots/'.$snapshot->id)
            ->assertOk()
            ->assertJsonPath('payload_hash', hash('sha256', $raw))
            ->assertJsonPath('redaction_applied', true)
            ->assertJsonPath('redacted_raw_response', '[{"PullZoneId":101,"MonthlyUsage":1.234567891,"ApiKey":"[REDACTED]"}]')
            ->assertDontSee('never-expose-this');
    }

    public function test_invoice_check_records_exact_bunny_comparison_and_rejects_historical_month_without_snapshot(): void
    {
        $this->summarySnapshot(101, '1.2345');
        $result = app(BunnyInvoiceCheckService::class)->check(now('UTC')->format('Y-m'), 101, '1.25', 'USD');
        $this->assertSame('1.2345', $result['reported_monthly_usage']);
        $this->assertSame('0.01550000', $result['variance']);
        $this->assertDatabaseHas('bunny_invoice_checks', ['id' => $result['id'], 'data_quality' => 'exact']);

        try {
            app(BunnyInvoiceCheckService::class)->check('2025-01', 101, '1.25', 'USD');
            $this->fail('A current Bunny snapshot must not be used to verify a historical invoice month.');
        } catch (\Illuminate\Validation\ValidationException $exception) {
            $this->assertArrayHasKey('billing_period', $exception->errors());
        }
    }

    public function test_platform_super_admin_can_read_verification_data_and_only_live_mode_requires_confirmation_phrase(): void
    {
        $user = User::factory()->create();
        PlatformAdmin::factory()->create(['user_id' => $user->id]);
        $this->actingAs($user)->getJson('/api/platform/bunny-usage')->assertOk()->assertJsonPath('charging_mode', 'shadow');
        $this->actingAs($user)->putJson('/api/platform/bunny-usage/charging-mode', ['mode' => 'live', 'confirmation' => 'yes'])->assertUnprocessable();
        $this->actingAs($user)->putJson('/api/platform/bunny-usage/charging-mode', ['mode' => 'live', 'confirmation' => 'ENABLE LIVE BUNNY BILLING'])->assertOk();
        $this->assertDatabaseHas('billing_mode_audits', ['actor_id' => $user->id, 'previous_mode' => 'shadow', 'new_mode' => 'live']);
    }

    private function summarySnapshot(int $zoneId, string $usage): BunnyRawSnapshot
    {
        $raw = '[{"PullZoneId":'.$zoneId.',"MonthlyUsage":'.$usage.',"MonthlyBandwidthUsed":12345}]';
        return app(BunnyRawSnapshotWriter::class)->store(null, 'billing_summary', new BunnyApiResponse('https://api.bunny.net/billing/summary', json_decode($raw, true), $raw, 200));
    }

    private function librarySnapshot(Tenant $tenant): BunnyRawSnapshot
    {
        $raw = '{"Id":909,"StorageUsage":1000,"VideoCount":2,"ReplicationRegions":[],"PullZoneId":101,"StorageZoneId":303,"EncodingTier":0,"EnableTranscribing":false,"EnableDRM":false,"DrmVersion":0}';
        return app(BunnyRawSnapshotWriter::class)->store($tenant, 'library_details', new BunnyApiResponse('https://api.bunny.net/videolibrary/909', json_decode($raw, true), $raw, 200));
    }

    private function addPricing(Tenant $tenant, string $markup): void
    {
        PricingVersion::create(['tenant_id' => null, 'metric' => 'bunny_monthly_usage_amount', 'unit_price' => '1', 'markup_percent' => $markup, 'currency' => 'USD', 'unit' => 'USD', 'effective_from' => now('UTC')->startOfMonth(), 'created_by' => User::factory()->create()->id]);
    }
}
