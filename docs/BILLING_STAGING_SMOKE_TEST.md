# Manual top-up staging smoke test

Run this against a staging tenant and staging Super Admin account only. Do not enable Live Bunny charging or use a real payment account.

## Prepare

1. In Super Admin, confirm the tenant wallet currency (for example EGP), enable the manual payment method globally and for that tenant, and enter temporary staging transfer details.
2. Sign in as the tenant administrator and open `/teacher/billing/topups`.
3. Note the displayed wallet balance and choose an amount that is easy to distinguish from the amount you will approve (example: claim EGP 50.00, approve EGP 47.25).
4. Use a staging-only transaction number and a test receipt file. Do not reuse an image already submitted; receipt hashes are unique.

## Submit a request

1. Choose the matching transfer method, enter the claimed amount, transaction number and transfer date, and upload a JPG/PNG/PDF receipt smaller than 10 MiB.
2. Submit once. Confirm the page shows a unique `TOPUP-...` reference and status `pending`.
3. Refresh the wallet page. Confirm the wallet balance is unchanged and no top-up ledger transaction or credit receipt exists for the pending request.
4. Confirm a Super Admin notification/alert appears. If email is configured in staging, confirm the email arrives.

## Review and approve

1. Sign in as Super Admin and open `/superadmin/dashboard/billing-topups`.
2. Find the request by tenant and reference. Compare claimed amount, transfer method, transaction number and receipt preview.
3. Enter the actually received amount (example EGP 47.25) and approve.
4. Confirm the request becomes `approved`, `received_amount` is EGP 47.25, and the wallet increases by exactly EGP 47.25 (not the EGP 50.00 claim).
5. Confirm exactly one `topup` ledger row exists with the same reference, correct actor/approver, idempotency key, currency and resulting balance.
6. Open the tenant transaction history and download the receipt in Arabic and English. Confirm the sequential receipt number, tenant, method, EGP 47.25 amount, date, reference and approver are correct.
7. Open the receipt URL in a private browser without authentication and confirm access is denied. Open it as a different tenant and confirm it is not found. Confirm the signed link expires after 10 minutes.

## Idempotency and rejection checks

1. Attempt to approve the already approved request again. It must not add a second ledger row or receipt.
2. Submit the same payment-method transaction number again with a different test receipt. The duplicate must be rejected and the wallet unchanged.
3. Submit a new test request and reject it with a reason. Confirm the reason is shown in tenant history and the wallet/ledger remain unchanged.
4. Upload the same receipt file again under a different transaction number. The duplicate file hash must be rejected.

## Record results

Record staging URL, tenant ID, request reference, claimed and received amounts, before/after wallet balances, ledger transaction ID, receipt number, Arabic/English PDF result, authorization result and any notification result. Do not copy receipt contents, credentials, or payment account secrets into a ticket.
