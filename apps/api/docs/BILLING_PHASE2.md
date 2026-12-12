# Bunny Usage Billing — Phase 2

## Architecture

The backend owns every Bunny request and stores an immutable raw response before deriving usage. Account-level replies have `tenant_id = NULL`; library and Stream replies are scoped to the owning tenant. Usage snapshots and charge previews point to the raw snapshot that supports them. Only a `usage_charge` or `adjustment` ledger entry changes a billing wallet.

```mermaid
erDiagram
  TENANTS ||--o| TENANT_BUNNY_SETTINGS : owns
  TENANTS ||--o{ USAGE_SNAPSHOTS : derives
  TENANTS ||--o{ CHARGE_PREVIEWS : previews
  TENANTS ||--o{ BILLING_WALLETS : owns
  BILLING_WALLETS ||--o{ BILLING_WALLET_TRANSACTIONS : records
  BUNNY_RAW_SNAPSHOTS ||--o{ USAGE_SNAPSHOTS : supports
  BUNNY_RAW_SNAPSHOTS ||--o{ CHARGE_PREVIEWS : supports
  BUNNY_RAW_SNAPSHOTS ||--o{ BILLING_WALLET_TRANSACTIONS : evidence
  PRICING_VERSIONS ||--o{ CHARGE_PREVIEWS : prices
  RECONCILIATION_RUNS ||--o{ CHARGE_PREVIEWS : gates
```

## Accuracy design

| Metric / purpose | Official Bunny source | Quality and use |
| --- | --- | --- |
| Library storage and video count | Core `GET /videolibrary/{id}`: `StorageUsage`, `VideoCount`, `ReplicationRegions`, `PullZoneId`, `StorageZoneId` | `exact`, library scope. `StorageUsage` is the immediate storage quantity. |
| Per-video file storage | Stream `GET /library/{libraryId}/videos`, `items[].storageSize`; detailed rendition information from `GET /library/{libraryId}/videos/{videoId}/storage` (`data.encoded[*].size`, `thumbnails`, `previews`, `originals`, `mp4Fallback`, `miscellaneous`) | Per-video values are informational. An explicit `unallocated` row reconciles their sum to the exact library total. Rendition components remain separate explanatory rows. |
| Views and watch time | Stream `GET /library/{libraryId}/statistics`, `viewsChart`, `watchTimeChart`, UTC `dateFrom`/`dateTo`, optional `videoGuid` | `exact` at the returned library/video scope. |
| Current monthly Pull Zone bandwidth and cost | Core `GET /billing/summary`, each row's `PullZoneId`, `MonthlyBandwidthUsed`, `MonthlyUsage` | `exact` for that Pull Zone and current month. The full account response is stored once as an account-level snapshot; tenant derivation filters to the library's linked Pull Zone. `MonthlyUsage` is retained from the raw decimal text to avoid binary-float rounding. |
| Informational regional bandwidth | Core `GET /statistics` for the linked Pull Zone: `BandwidthUsedChart`, `GeoTrafficDistribution`, `TotalBandwidthUsed` | Statistics are display-only. Any regional cost derived from them remains `estimated` until Bunny confirms the geo-to-billing-region mapping. |
| Storage history | Core `GET /storagezone/{id}/statistics`, `StorageUsedChart` (documented as daily integer usage) | `exact` daily quantity. Storage monetary previews remain held because the invoice-period integration/replication price calculation still needs confirmation and configuration. No storage charge is guessed. |
| Account reconciliation | Core `GET /billing` (`MonthlyBandwidthUsed`, regional traffic charge fields) and `GET /billing/summary` | The daily job compares configured tenant Pull Zone totals with account Pull Zone rows and compares summed `MonthlyUsage` with regional account traffic charges. Missing, stale, unassigned, or out-of-tolerance Pull Zones hold charges. Account-level storage-byte quantity is not documented and remains explicitly unavailable. |
| Transcribing / DRM audit | Core `GET /videolibrary/{id}/transcribing/statistics` and `GET /videolibrary/{id}/drm/statistics` | Raw responses are retained. These metrics are not charged in Phase 2. The library feature guard holds billing if an unapproved/unknown paid feature is enabled. |

Official endpoint pages: [library details](https://bunny.net/docs/api-reference/core/stream-video-library/get-video-library), [video list](https://bunny.net/docs/api-reference/stream/manage-videos/list-videos), [video storage info](https://bunny.net/docs/api-reference/stream/manage-videos/get-video-storage-size-info), [video statistics](https://bunny.net/docs/api-reference/stream/manage-videos/get-video-statistics), [Billing Summary](https://bunny.net/docs/api-reference/core/billing/get-billing-summary), [Pull Zone statistics](https://bunny.net/docs/api-reference/core/statistics/get-statistics), [Storage Zone statistics](https://bunny.net/docs/api-reference/core/storage-zone/get-storage-zone-statistics), [account billing](https://bunny.net/docs/api-reference/core/billing/get-billing-details), [transcribing statistics](https://bunny.net/docs/api-reference/core/stream-video-library/get-video-library-transcribing-statistics), [DRM statistics](https://bunny.net/docs/api-reference/core/stream-video-library/get-video-library-drm-statistics), [library provisioning](https://bunny.net/docs/api-reference/core/stream-video-library/add-video-library), [library update](https://bunny.net/docs/api-reference/core/stream-video-library/update-video-library), [Stream pricing](https://bunny.net/docs/stream/pricing), and [CDN pricing](https://bunny.net/docs/cdn/pricing).

## Billing-period and charge rules

- All timestamps and daily buckets use UTC. A billing period is a UTC calendar month, configurable in environment. The initial billing month boundary assumption still needs confirmation against the Bunny invoice.
- `billing:bunny-sync` queues enabled tenant libraries on the `billing` queue. A worker must consume that queue. It retries failures; retries store additional immutable raw snapshots but derived rows are upserted and ledger keys are idempotent.
- `billing:bunny-reconcile` compares the tenant Pull Zone set with the account Billing Summary. Any missing, stale, unassigned, or out-of-tolerance Pull Zone holds charges.
- The configured unit price and markup are applied only to newly observed cumulative `MonthlyUsage` deltas. Pricing versions are effective at UTC month boundaries. If a price boundary falls between cumulative observations, the period is held because Bunny does not return an exact intra-gap delta.
- The final cumulative amount is rounded half-up to two decimal places. Money remains decimal strings/DECIMAL in calculations and persistence. Corrections append an `adjustment`; prior ledger entries are never edited.
- `BILLING_CHARGING_MODE=shadow` is the default. Shadow mode writes previews only. Live mode requires a Super Admin confirmation phrase and stores actor, timestamp, previous mode, and new mode in `billing_mode_audits`.
- Storage usage is visible exactly. The global/per-tenant `billing.storage_pricing_mode` defaults to `held`; opt-in `library_storage_usage` creates an explicitly estimated StorageUsage-based monthly approximation, while `bundled_in_bandwidth` creates no separate storage line. Neither opt-in mode is enabled by default. Geo-derived bandwidth costs remain estimated and do not feed wallet charges.
- Manual invoice checks are available for the current month while a corresponding raw Billing Summary snapshot exists. A current response cannot verify a historical invoice period; historical invoice comparisons need a retained period snapshot.

## Setup

1. Configure the central API key in `BUNNY_API_KEY` / platform Bunny settings and provision each library with its own encrypted Stream API key. The required account key permissions are the documented endpoint permissions (`Billing.Read`, library read/statistics, and Storage Zone statistics).
2. Leave `BILLING_CHARGING_MODE=shadow`. Configure unit prices and markup in Super Admin with a UTC month-start effective date. Do not enable live mode until the actual Bunny invoice and period boundary are checked.
3. Run `php artisan migrate --force`.
4. Run `php artisan billing:bunny-sync` and have a queue worker consume `billing`: `php artisan queue:work --queue=billing,default --tries=3`.
5. Run `php artisan billing:bunny-reconcile` and `php artisan billing:bunny-audit-features`; inspect the Bunny Usage page and held reasons.
6. Keep Laravel's scheduler running (`php artisan schedule:work` in development, the normal scheduler cron in production). The daily tasks queue usage, audit features, reconcile, and alert on holds older than `BILLING_MAX_HOLD_HOURS` (default 72).
7. Keep `BILLING_PERIOD_TIMEZONE=UTC`, `BILLING_PERIOD_BOUNDARY=calendar_month`, and tolerance values explicit. `BILLING_STORAGE_BYTES_PER_GB` and `BILLING_PRICE_STORAGE_PER_GB_MONTH` remain unset until the exact storage computation is confirmed.
8. Compare the current invoice with `php artisan billing:bunny-invoice-check YYYY-MM PULL_ZONE_ID AMOUNT --currency=USD --notes="invoice reference"`. Bunny's current summary cannot verify prior months after its monthly counter rolls over.

## Open verification items

1. Confirm whether Bunny invoice months use UTC calendar months for the account.
2. Compare per-Pull-Zone `MonthlyUsage` to a real invoice line and confirm its currency and adjustment timing.
3. Ask Bunny support to confirm `GeoTrafficDistribution` region mapping before displaying a derived regional cost as exact.
4. Confirm the exact storage billing-period integration rule and replication price composition. Storage charges stay held pending this.
5. Account-level billing documents storage charges, but not an aggregate storage-byte total; confirm an account quantity endpoint or accept that storage cannot pass account-level quantity reconciliation.
6. Provide recorded, sanitized Bunny API responses from the real account for fixture replacement/extension. Current checked-in `*.contract.json` fixtures exercise the documented response schema but are deterministic contract fixtures, not captures from the user's account.
7. Tenant wallet currency may be EGP while Bunny MonthlyUsage is USD. No exchange-rate source or conversion policy is configured; currency mismatch holds live deductions.
