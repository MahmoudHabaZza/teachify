# Billing mandatory test coverage

Coverage is marked only where the named test body makes an assertion for the behavior. Phase 2/3 tests are in `apps/api/tests/Feature`; their names are shortened below as `BunnyUsagePhase2Test`, `BillingTopupPhase3Test`, `BillingWalletConcurrencyTest`, and `BillingPhase4Test`.

| Phase | Mandatory check | Test and asserted behavior |
| --- | --- | --- |
| 2 | Cost calculation, decimal parsing and central half-up rounding | `BunnyUsagePhase2Test::test_rounding_uses_decimal_strings_and_half_up_rule`; `test_exact_decimal_parser_handles_scientific_notation_without_float_conversion` |
| 2 | Official Bunny contract fixture paths, response fields and DTO shapes | `BunnyUsagePhase2Test::test_documented_bunny_summary_and_stream_list_routes_use_the_expected_keys_and_response_shapes` |
| 2 | Provisioning disables unapproved paid features | `BunnyUsagePhase2Test::test_provisioning_enforces_only_documented_free_and_disabled_paid_library_settings` |
| 2 | Daily feature guard detects and resolves violations | `BunnyUsagePhase2Test::test_feature_guard_alerts_on_unapproved_paid_feature_and_resolves_it_without_disabling_sync` |
| 2 | Immutable/encrypted raw snapshots and secret redaction | `BunnyUsagePhase2Test::test_raw_snapshot_payload_redacts_keys_and_encrypts_the_exact_raw_body`; `test_raw_snapshot_database_guards_reject_update_and_delete` |
| 2 | Per-video storage reconciles to exact library total with remainder | `BunnyUsagePhase2Test::test_library_and_video_storage_reconcile_with_an_explicit_remainder` |
| 2 | Documented per-video rendition sizes | `BunnyUsagePhase2Test::test_documented_video_storage_response_derives_exact_informational_rendition_sizes` |
| 2 | Estimated video bandwidth plus unallocated remainder equals exact library total | `BunnyUsagePhase2Test::test_estimated_per_video_bandwidth_and_unallocated_line_reconcile_to_exact_pull_zone_total` |
| 2 | Shadow previews never mutate wallet or create usage charges | `BunnyUsagePhase2Test::test_shadow_mode_stores_expected_amount_without_creating_or_changing_wallet` |
| 2 | Delta charging, repeat runs, hold/release | `BunnyUsagePhase2Test::test_period_hold_releases_and_delta_charging_never_recharges_the_cumulative_total`; `BillingWalletConcurrencyTest::test_two_simultaneous_usage_charges_with_same_idempotency_key_apply_once` |
| 2 | Historical correction appends adjustment without editing original | `BunnyUsagePhase2Test::test_adjustment_appends_a_correction_without_editing_the_original_charge` |
| 2 | Account reconciliation, missing Pull Zone and complete tenant mapping | `BunnyUsagePhase2Test::test_account_reconciliation_holds_when_any_bunny_pull_zone_is_not_assigned_to_a_tenant`; `test_reconciliation_matches_all_configured_tenant_pull_zones_to_account_totals` |
| 2 | Super Admin aggregate access denied to tenants; evidence redacted | `BunnyUsagePhase2Test::test_platform_bunny_usage_endpoint_requires_platform_admin_authentication`; `test_tenant_user_cannot_read_super_admin_bunny_usage_aggregates`; `test_calculation_evidence_endpoint_redacts_secrets_but_preserves_exact_raw_amount_text` |
| 2 | Invoice comparison and unsupported historical check | `BunnyUsagePhase2Test::test_invoice_check_records_exact_bunny_comparison_and_rejects_historical_month_without_snapshot` |
| 2 | Charging mode live confirmation is explicit/audited | `BunnyUsagePhase2Test::test_platform_super_admin_can_read_verification_data_and_only_live_mode_requires_confirmation_phrase` (isolated testing DB only; this work did not change the real charging mode) |
| 2 | Storage pricing `held`, opt-in estimated approximation, delta/idempotency, and bundled line | `BunnyUsagePhase2Test::test_storage_pricing_modes_default_hold_and_opt_in_approximation_is_delta_idempotent` |
| 1/2 | Two simultaneous allocations with the same idempotency key credit once | `BillingWalletConcurrencyTest::test_two_simultaneous_allocations_with_same_key_apply_once` |
| 3 | Manual top-up pending state does not credit; approve a different actual amount once; private receipt | `BillingTopupPhase3Test::test_manual_topup_is_pending_then_approves_actual_amount_once_and_issues_private_receipt` |
| 3 | Rejection reason; duplicate transaction number; duplicate receipt hash | `BillingTopupPhase3Test::test_manual_rejection_duplicate_transaction_and_duplicate_receipt_hash_never_credit` |
| 3 | Package credit only after approval; bonus is a separate ledger entry | `BillingTopupPhase3Test::test_manual_package_credits_only_on_approval_and_bonus_is_a_separate_ledger_line` |
| 3 | Voucher code is stored hashed; valid use, reuse, attempts are logged | `BillingTopupPhase3Test::test_vouchers_are_hashed_single_use_currency_scoped_and_attempts_are_logged` |
| 3 | Voucher expiry, tenant restriction, revoke and brute-force lockout | `BillingTopupPhase3Test::test_voucher_expiry_tenant_restriction_revocation_and_lockout_are_enforced` |
| 3 | Unknown and tenant-restricted voucher do not reveal code existence | `BillingPhase4Test::test_voucher_unknown_and_tenant_restricted_codes_have_the_same_public_error` |
| 3 | Concurrent voucher redemption credits once | `BillingWalletConcurrencyTest::test_two_simultaneous_redemptions_of_the_same_voucher_credit_once` |
| 3 | Gateway fee math, currency/amount/order verification, retry/replay | `BillingTopupPhase3Test::test_gateway_fee_pass_through_math_signature_amount_and_replay_are_idempotent` |
| 3 | Invalid gateway signature logs encrypted body and does not credit | `BillingTopupPhase3Test::test_gateway_rejects_invalid_signature_without_credit_and_logs_encrypted_payload` |
| 3 | Concurrent duplicate successful webhooks credit once | `BillingWalletConcurrencyTest::test_two_simultaneous_success_webhooks_for_one_gateway_payment_credit_once` |
| 3 | Currency mismatch and public receipt storage rejection | `BillingTopupPhase3Test::test_currency_mismatch_is_rejected_and_receipt_files_remain_on_private_disk` |
| 3 | Global/per-tenant method toggles and audit record | `BillingTopupPhase3Test::test_method_switch_can_override_global_defaults_per_tenant_and_is_audited` |
| 3 | Postpaid blocked in shadow; only live/reconciled charges invoiced; partial payment | `BillingTopupPhase3Test::test_postpaid_invoices_are_blocked_in_shadow_and_only_include_reconciled_live_charges_with_partial_payment` |
| 3 | Overdue reminders/restrictions follow configured policy and clear after payment | `BillingTopupPhase3Test::test_overdue_invoices_apply_configured_restriction_and_remove_it_after_payment` |
| 3/4 | Tenant history and signed receipt are isolated across tenants | `BillingTopupPhase3Test::test_tenant_topup_routes_and_signed_receipts_never_expose_another_tenants_records`; `BillingPhase4Test::test_receipt_invoice_and_usage_statement_render_arabic_and_english_and_remain_private` |
| 3/4 | Private PDF receipt/invoice/statement routes require authentication and reject cross-tenant reads | `BillingPhase4Test::test_receipt_invoice_and_usage_statement_render_arabic_and_english_and_remain_private`; `test_all_tenant_and_platform_billing_routes_require_authentication` |
| 3/4 | New Super Admin billing routes reject unauthenticated access | `BillingPhase4Test::test_all_tenant_and_platform_billing_routes_require_authentication` (covers each registered top-up, wallet, Bunny usage, audit, evidence and setting endpoint) |
| 4 | Tenant overview is scoped, reads derived snapshots, reports freshness/UTC, shadow preview, avoids N+1 growth | `BillingPhase4Test::test_usage_dashboard_is_tenant_scoped_and_reads_only_derived_snapshots` (query count asserted <= 40) |
| 4/5 | Configurable low-balance threshold and zero-balance grace restriction; no content deletion | `BillingPhase4Test::test_usage_dashboard_is_tenant_scoped_and_reads_only_derived_snapshots`; `test_zero_balance_policy_enforces_configured_restriction_after_grace_and_never_removes_content` |
| 4 | Video export/detail are tenant-scoped and bandwidth reconciliation is visible | `BillingPhase4Test::test_video_csv_and_detail_routes_are_scoped_and_reconcile_unallocated_bandwidth` |
| 4 | Per-video day detail includes transparently estimated cost; invoice CSV is tenant-authorized | `BillingPhase4Test::test_video_csv_and_detail_routes_are_scoped_and_reconcile_unallocated_bandwidth`; `test_receipt_invoice_and_usage_statement_render_arabic_and_english_and_remain_private` |
| 4 | Arabic/English PDFs contain receipt/invoice/statement amounts and numbering, enforce private authorization | `BillingPhase4Test::test_receipt_invoice_and_usage_statement_render_arabic_and_english_and_remain_private` |
| 5 | Scheduled ledger integrity job detects mismatch and recovers after correction | `BillingPhase4Test::test_scheduled_ledger_integrity_check_detects_and_resolves_balance_mismatch` |

Tenant browser/API feature coverage uses Laravel's HTTP feature test harness because the repository has no Playwright/Webdriver setup. The full suite command is `php artisan test` with no filter.
