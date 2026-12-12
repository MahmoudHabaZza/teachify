# Billing wallet foundation — Phase 1

## Scope

Phase 1 implements tenant billing wallets, an append-only transaction ledger, tenant-scoped balance/history reads, and Super Admin manual allocations. It does not sync Bunny usage, calculate usage costs, charge usage, or reconcile Bunny data; those belong to later approved phases.

## Storage

The application already uses `wallets` and `wallet_transactions` for student course purchases. The SaaS billing wallet therefore uses separate `billing_wallets` and `billing_wallet_transactions` tables. This separation prevents student balances, transactions, and permissions from mixing with a tenant's platform billing account.

`billing_wallets` stores one current balance per tenant as `DECIMAL(18,2)`. `billing_wallet_transactions` stores signed amounts (credits positive, deductions negative), resulting balance, currency, reference, required reason for manual allocation, actor, optional future snapshot link, metadata, and idempotency key. The wallet-to-tenant relationship is also enforced by a composite database foreign key. Ledger model updates/deletes are rejected, and database foreign keys prevent deleting a tenant or wallet once its financial record exists. A balance read does not create a wallet row; wallets are created with the first allocation/credit.

## Write flow

`BillingWalletService::allocate` opens a database transaction, creates/locks the tenant wallet row, checks the idempotency key, applies the signed decimal amount with BCMath, rejects a negative resulting balance, updates the wallet balance, and appends the immutable entry. Reusing an idempotency key with the same payload returns the original entry; using the key with a different payload is rejected. The Super Admin endpoint requires an explicit credit/debit direction, amount, reason, and idempotency key.

## Endpoints

- Tenant admin: `GET /api/v1/teacher/billing/wallet` — current internal balance and paginated ledger. Tenant comes from the existing tenant identification/membership middleware; the controller additionally requires a tenant owner/admin role.
- Super Admin: `GET /api/platform/billing-wallets` — paginated tenant list and balances.
- Super Admin: `GET /api/platform/billing-wallets/{tenant}/transactions` — selected tenant ledger.
- Super Admin: `POST /api/platform/billing-wallets/{tenant}/allocations` — idempotent manual credit or debit with a mandatory reason.

## UI

- Tenant admin: `/teacher/billing` shows the internal wallet balance and transaction history.
- Super Admin: `/superadmin/dashboard/billing-wallets` shows tenant balances, history, and the manual allocation form.

## Verification

`tests/Feature/BillingWalletLedgerTest.php` covers signed allocations, negative-balance rejection, retry idempotency, immutable ledger entries, tenant balance isolation, and the tenant endpoint's scoped results. Run it from `apps/api` with `php artisan test --filter=BillingWalletLedgerTest` after Composer dependencies are installed.

## Phase boundary

No external payment/top-up flow is enabled in Phase 1. No balance is changed by Bunny configuration, Bunny account top-ups, or any usage data. Usage and reconciliation require Phase 2 approval and implementation.
