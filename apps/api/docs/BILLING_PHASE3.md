# Billing top-up methods (Phase 3)

## Included

- All wallet credits go through `BillingWalletService::credit()`. The service applies tenant currency/precision checks, serializes tenant ledger writes, enforces idempotency, creates the append-only ledger row, issues a sequential receipt number, and records an audit event.
- Manual requests support private receipt files, per-tenant rate limits, unique payment-method/transaction pairs and file hashes, review with the received amount, rejection reasons, cancellation, and optional package purchase. Pending requests do not credit a wallet.
- Voucher batches keep only SHA-256 code hashes after one-time generation. Redemption logs attempts, applies expiry/tenant/revocation/use checks and lockout, then credits through the same wallet service.
- Packages grant their base and bonus amounts only after payment approval; bonus is a separate ledger credit.
- Postpaid invoice generation checks trusted status, per-tenant credit settings, live mode, reconciled evidence, and held usage. Partial manual invoice payments are supported. Shadow mode blocks invoice generation.
- Gateway calls use the `PaymentGateway` interface and Paymob adapter. Gateway defaults off; sandbox credentials are environment-only. Webhook payloads are logged encrypted and credits are idempotent. Optional fee pass-through is itemized separately from the wallet credit.
- Daily overdue processing sends reminders and applies the configured warn, upload-block, or playback-pause policy through middleware. Restrictions do not delete media.

## Defaults and setup

Manual requests, vouchers, and packages default on. Postpaid and gateway default off. A global method can be overridden per tenant. Configure transfer information in the Super Admin billing top-ups page. Configure Paymob only with sandbox credentials first (`BILLING_PAYMOB_ENABLED=false` by default); the webhook URL is `/api/v1/billing/paymob/webhook`. The configured HMAC secret, integration ID, and webhook event fields must match the Paymob account. The daily schedule runs `billing:process-overdue-invoices`; the application scheduler and queue worker must be active for notifications and background processing.

Receipt uploads use the private local disk and authenticated, signed downloads. Do not expose the private disk through a public symlink. Keep Laravel `APP_KEY` stable because gateway and webhook secrets/payloads use encrypted casts.

## Evidence and operating constraints

- This phase does not change the Phase 2 charging mode. It remains Shadow unless a Super Admin explicitly changes it through the Phase 2 control.
- Invoice lines are sourced only from existing live usage-charge ledger rows with reconciliation evidence; previews and held periods are excluded.
- Amounts are stored as fixed-precision decimal strings and currency must match the tenant wallet. No implicit currency conversion occurs.
- Voucher plaintext is returned only during batch generation/export response; it is not stored for later export.
- Gateway and chat webhook integrations have automated tests using fakes. No real Paymob account, bank transfer, Telegram/WhatsApp endpoint, or Bunny invoice has been exercised.

## Known assumptions / follow-up

- Generic notification webhooks send JSON with an optional bearer token; endpoint-specific Telegram/WhatsApp formats and delivery guarantees are not assumed.
- Paymob adapter verification uses the existing Paymob service contract and sandbox configuration. Confirm the production account's signature settings and event payload before enabling the gateway.
- Receipt, invoice, and usage statement PDFs use mPDF with RTL shaping and the embedded Cairo font. The Cairo SIL Open Font License is included in `resources/fonts/Cairo-OFL.txt`; configurable platform branding and Arabic/English output are available. mPDF's GPL-2.0-or-later license requires review for this commercial distribution model.
- Postpaid upload/playback enforcement is middleware-based on the media upload and video playback routes currently registered in this application. Recheck route coverage if new media delivery paths are added.
- The operational server must provision scheduler/queue workers and private storage permissions as part of its normal deployment process; this phase was not deployed.

Phase 4 and 5 operations, accuracy, security, and go-live requirements are documented in [`docs/BILLING_PHASE4_5.md`](../../../docs/BILLING_PHASE4_5.md). The manual top-up staging procedure is in [`docs/BILLING_STAGING_SMOKE_TEST.md`](../../../docs/BILLING_STAGING_SMOKE_TEST.md).
