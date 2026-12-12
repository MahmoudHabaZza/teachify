# Billing phases 4 and 5

## Architecture and data flow

```mermaid
erDiagram
  TENANTS ||--o| BILLING_WALLETS : owns
  BILLING_WALLETS ||--o{ BILLING_WALLET_TRANSACTIONS : append_only_ledger
  TENANTS ||--o| TENANT_BUNNY_SETTINGS : owns_library
  TENANTS ||--o{ BUNNY_RAW_SNAPSHOTS : captures
  BUNNY_RAW_SNAPSHOTS ||--o{ USAGE_SNAPSHOTS : derives
  BUNNY_RAW_SNAPSHOTS ||--o{ CHARGE_PREVIEWS : supports
  PRICING_VERSIONS ||--o{ CHARGE_PREVIEWS : prices
  TENANTS ||--o{ BILLING_TOPUP_REQUESTS : requests
  BILLING_TOPUP_REQUESTS ||--o| BILLING_WALLET_TRANSACTIONS : approval_credit
  BILLING_WALLET_TRANSACTIONS ||--o| BILLING_CREDIT_RECEIPTS : receipt
  BILLING_INVOICES ||--o{ BILLING_INVOICE_LINES : itemizes
  BILLING_GATEWAY_PAYMENTS ||--o{ BILLING_GATEWAY_WEBHOOKS : receives
  TENANTS ||--o{ RECONCILIATION_RUNS : evaluated
```

All wallet changes use `BillingWalletService`. Signed decimal ledger entries are append-only at both the Eloquent and database-trigger levels. Raw Bunny response bodies are immutable and encrypted; normalized `usage_snapshots` and `charge_previews` are derived from those stored snapshots. Tenant APIs use the current tenant context and tenant IDs in every query; platform APIs require the platform super-admin middleware.

## Accuracy design

| Number | Source and scope | Quality and billing behavior |
| --- | --- | --- |
| Pull Zone bandwidth and Bunny MonthlyUsage | Official Core API `GET /billing/summary`, matched by `PullZoneId`, reading `MonthlyBandwidthUsed` and `MonthlyUsage` | Exact at Pull Zone/month scope. MonthlyUsage is the only bandwidth charge basis. It is cumulative and charges use deltas. |
| Library storage bytes | Official Core API `GET /videolibrary/{id}`, `StorageUsage` | Exact at library snapshot scope. Monetary storage is held by default. `library_storage_usage` is an explicitly estimated monthly approximation; `bundled_in_bandwidth` adds no separate storage line and requires an inclusive configured bandwidth price. |
| Library daily storage history | Official Core API `GET /storagezone/{id}/statistics`, `StorageUsedChart` | Exact as returned for the Storage Zone/date. Video rendition sizes are informational and are reconciled with an explicit unallocated remainder. |
| Views and watch time | Official Stream API `GET /library/{libraryId}/statistics`, `viewsChart`, `watchTimeChart`, optional documented `videoGuid` | Exact for the requested library or video and date range. |
| Video details and rendition sizes | Official Stream API `GET /library/{libraryId}/videos` and `GET /library/{libraryId}/videos/{videoId}/storage` | Informational. Per-video bandwidth is estimated from aggregate Pull Zone bytes and video view share; an unallocated remainder reconciles the allocation. |
| Regional traffic cost | Official Core API `GET /statistics`, `GeoTrafficDistribution` | Display only and estimated until Bunny confirms the geographic-to-billing-region mapping. It is never charged. |
| Account billing | Official Core API `GET /billing` and `GET /billing/summary` | Exact only for fields returned directly. The documented account billing response does not provide an account-level storage byte total; the console labels it unavailable rather than inventing one. |
| Transcribing and DRM feature checks | Official Core API library transcribing and DRM statistics endpoints | Used to flag unapproved billable features; not charged in this phase. |

The endpoint links and documented response fields are listed in [Phase 2 accuracy notes](../apps/api/docs/BILLING_PHASE2.md). The UTC billing boundary defaults to calendar-month start at 00:00 UTC. `BILLING_PERIOD_TIMEZONE` and `BILLING_PERIOD_BOUNDARY` make the policy explicit/configurable; before live mode, compare a full shadow month to the invoice and confirm the boundary with Bunny. Regional geo mapping is not confirmed. Per-tenant wallet currency is never converted implicitly.

### Storage pricing modes

`billing.storage_pricing_mode` is `held` by default and is configurable globally or per tenant. `library_storage_usage` uses the latest exact library `StorageUsage` byte count and configured GiB-month price, prorated by elapsed UTC calendar-month days. Because Bunny's invoiced storage-period averaging and replication billing details have not been verified, this amount is labeled estimated and must be checked against a real invoice. `bundled_in_bandwidth` emits no separate storage charge; the configured MonthlyUsage unit price must already include the agreed storage margin. Neither mode was activated by this implementation.

## Documents and fonts

Receipts, invoices, and usage statements use mPDF with its RTL/shaping support and the Cairo font. Cairo is distributed under SIL Open Font License 1.1; the license is included beside the font at `apps/api/resources/fonts/Cairo-OFL.txt`. Platform logo, legal name, business address, and tax ID are configurable in Super Admin. PDFs are generated in Arabic (RTL) or English (LTR). Receipt/invoice sequences are serialized in the database. The PDF output is private and route authorization is tenant-scoped or platform-super-admin-scoped.

mPDF is licensed under GPL-2.0-or-later. This is a commercial software distribution, so the platform owner should have counsel review the dependency license and distribution model before shipping PDFs externally. The PDF temporary directory is private under `storage/framework/mpdf`.

## UI and safety

- Tenant `/teacher/billing` reads its charts and usage from persisted `usage_snapshots`; the browser never calls Bunny. It includes wallet, period preview/hold values, quality labels/method tooltips, UTC basis, date ranges, search, sorting, status filter, pagination, CSV export, transaction/invoice/statement links, and per-video daily details.
- Shadow mode displays estimated costs as previews and does not imply that wallet funds were deducted. `billing.charging_mode` remains `shadow`.
- Tenant `/teacher/billing/topups` lists enabled methods, receipts, invoices, request status/reason, package selection, transfer details, voucher redemption and gateway fee quote.
- Per-tenant low-balance threshold and zero-balance policy are managed by Super Admin. Threshold `0` disables the warning; zero balance defaults to warn-only. Grace policy has an explicit duration and an explicit post-grace restriction. The tenant page shows the configured policy and warning; upload/playback restrictions never delete media.
- Super Admin `/superadmin/dashboard/bunny-usage` provides reconciliation, snapshots/evidence, held preview re-sync, charge mode control, effective pricing, storage pricing mode, and audit filtering endpoint access.
- Super Admin `/superadmin/dashboard/billing-topups` provides top-up review, transfer configuration, method toggles, voucher batches, packages, postpaid settings, fee settings, webhook settings, and PDF branding.

## Security review notes

- Tenant usage, video detail/export, statements, top-up history, receipt, and invoice endpoints are behind Sanctum and active tenant membership; controllers also require an owner/admin role and filter rows by the current tenant. Signed receipt links expire after 10 minutes and still require tenant authorization.
- Platform receipt previews and all billing administration routes require platform authentication and super-admin authorization. Receipt files are stored on the private local disk and downloaded through an authorized route; no public URL is returned.
- Uploads accept JPEG/PNG/WebP/PDF up to 10 MiB. Image uploads are re-encoded when GD is available to strip image metadata. PDF metadata is retained because no reliable PDF sanitizer is installed.
- Voucher and manual top-up routes have rate limits; vouchers also enforce tenant/IP lockout. Gateway callback payloads are encrypted at rest, HMAC checked, matched to amount/currency/order/integration, expiration-checked, and credited idempotently.
- No Bunny or Paymob key is returned by billing APIs. Bunny raw snapshots encrypt the original response body and redact payload secret fields. Keep credentials in environment/encrypted settings only.
- CSRF remains enforced for stateful Sanctum browser requests; signed receipt routes also verify URL signatures.
- `billing:verify-integrity` compares wallet balances with signed ledger sums and checks receipt/request/invoice sequence continuity; it runs daily and raises a billing alert on mismatch.

## Operations runbook

### Required runtime

1. Install PHP dependencies with `composer install --no-interaction` and run `php artisan migrate --force`.
2. Set `APP_KEY` and database/queue environment variables. Configure the central Bunny API key in the platform settings/environment and encrypted tenant library keys. Never put keys in frontend `NEXT_PUBLIC_*` variables.
3. Configure `BILLING_CHARGING_MODE=shadow`, `BILLING_CURRENCY`, `BILLING_PERIOD_TIMEZONE=UTC`, `BILLING_PERIOD_BOUNDARY=calendar_month`, tolerance and freshness values, and `BILLING_MAX_HOLD_HOURS` (72 by default). Storage pricing remains `held` until explicitly changed by a Super Admin.
4. Keep a queue worker running for `billing,default` with retries. Keep Laravel's scheduler active; sync, feature audit, reconciliation, hold alerts, overdue processing, and ledger integrity are scheduled daily/hourly.
5. Ensure `storage/app/private` and `storage/framework/mpdf` are writable by PHP and excluded from public web serving. Back up the database and private files together. Retain encrypted raw snapshots and the stable `APP_KEY`; without the key, private receipt and webhook payload recovery is impossible.
6. If Paymob is to be evaluated, use sandbox credentials only and configure `BILLING_PAYMOB_ENABLED=false` until callback verification has passed. Do not enable notification webhooks until a real endpoint and authentication method are configured.

Useful commands: `php artisan billing:bunny-sync`, `php artisan billing:bunny-reconcile`, `php artisan billing:bunny-audit-features`, `php artisan billing:bunny-invoice-check YYYY-MM PULL_ZONE_ID AMOUNT --currency=USD`, and `php artisan billing:verify-integrity`.

## Go-live checklist: do not skip

1. Keep Shadow mode for one full billing month and retain daily raw snapshots and previews.
2. Compare each tenant Pull Zone's exact Bunny `MonthlyUsage` with the actual Bunny invoice line; record and explain every variance.
3. Confirm with Bunny that the account invoice period boundary matches UTC calendar months (or configure the actual confirmed boundary).
4. Confirm Bunny's storage-period/replication billing rule and explicitly select a storage pricing mode. `held` is the current default.
5. Obtain Bunny support confirmation of `GeoTrafficDistribution` to billing-region mapping before treating regional costs as exact.
6. If using Paymob, validate signature, amount, currency, order, replay, out-of-order callback, fee and refund behavior against a sandbox merchant account and the merchant's configured HMAC fields.
7. Run the manual top-up staging checklist and verify the ledger, resulting balance, and private PDF receipt.
8. Resolve all reconciliation/ledger integrity alerts; verify receipt storage, backup restore, queue, and scheduler health.
9. Super Admin may then explicitly switch to Live using the confirmation phrase. The switch is audited. This implementation run does not perform the switch.

## Known limitations / manual verification

- No actual Bunny invoice or production Bunny key was available in this workspace. Pull Zone invoice matching, invoice-period boundaries, and GeoTrafficDistribution mapping still require the owner's invoice comparison and Bunny support ticket.
- `library_storage_usage` is an estimated approximation; its invoice averaging/replication behavior must be confirmed. `bundled_in_bandwidth` is only correct if the effective bandwidth price is configured to include storage.
- Paymob sandbox credentials and merchant callback behavior were not exercised against a live sandbox. No credentials are checked into code. Verify the exact webhook HMAC/event configuration before enabling it.
- Telegram/WhatsApp notification delivery was not exercised against a real account. The implementation uses a generic JSON webhook contract; each service's endpoint and authentication details must be confirmed by the owner.
- The staging manual transfer workflow requires a human to send/verify a transfer and approve it; follow the checklist below.
