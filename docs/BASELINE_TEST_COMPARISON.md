# Billing test baseline comparison

## Git states

- Phase 1 start baseline: `ee9dee13dec753fd879d1d5e509faa210810cf01`, immediately before Phase 1 commit `02e802daa18668eb009a5f4af3da3bee956c462c`.
- Pre-dependency-upgrade state: `5a62ab49d3dd010dead5b884ceee66e097827ba7`. Its lock resolves Laravel `v13.17.0` and has no mPDF.
- Current HEAD: `e3955510e3bd1fc16c88a64285569b0ff629af1e`. This single mixed commit contains the dependency update, Billing changes, and other application/UI changes. Working-tree files were preserved. No stash was used.
- Baseline and current checks ran in detached worktrees/current checkout. For a fair full-suite comparison, both used `APP_KEY=base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=` (ephemeral test key, not a production secret) and SQLite in-memory. `composer install` and `php artisan migrate:fresh --env=testing --force` succeeded on the baseline worktree. On the current checkout, `composer install --no-interaction` and `php artisan migrate:fresh --env=testing --force` also succeeded. The initial bare Artisan migration attempt tried MySQL and failed with root/no-password; rerunning with the SQLite test settings passed.

## Commands executed

Commands below ran from each state's `apps/api` directory. The baseline/current full comparisons set the same ephemeral test key in that shell; no real secret was displayed or copied.

```powershell
composer install
$env:DB_CONNECTION='sqlite'; $env:DB_DATABASE=':memory:'; php artisan migrate:fresh --env=testing --force
$env:APP_KEY='base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='; php artisan test
composer audit --no-interaction
```

On current source with the old lock, I also ran `composer install`, the same SQLite `migrate:fresh`, and the full unfiltered `php artisan test`; it produced 667 passed, 17 failed, zero errors, 2 skipped. Two failures are the new PDF routes because that lock does not include `mpdf/mpdf`. The six targeted classes used for the 11 regression fixes were each run with `php artisan test --filter=<ClassName>` against current/new-lock and current/old-lock code; after fixes all 40 tests passed in either dependency state.

## Full suite results

The exact full-suite command was `php artisan test` (no filter), after setting the shared ephemeral test key in the shell.

| State | Tests | Passed | Failed | Errors | Skipped | Composer install | migrate:fresh |
| --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| Phase 1 baseline `ee9dee13` (matched key) | 631 | 462 | 154 | 13 | 2 | pass | pass |
| Pre-upgrade commit `5a62ab49` (first run, no APP_KEY) | 631 | 453 | 153 | 23 | 2 | pass | pass |
| Current `e3955510` after fixes (matched key) | 686 | 669 | 15 | 0 | 2 | pass | pass |
| Current source + old lock (`5a62ab49` composer files) + matched key | 686 | 667 | 17 | 0 | 2 | pass | pass |

The first pre-upgrade full run lacked `APP_KEY` in its isolated worktree and is recorded for traceability, not used in the matched baseline comparison. With current source and old lock, all 15 remaining non-PDF failures are the same pre-existing tests, plus two Billing PDF tests fail because `mpdf/mpdf` is absent. Thus the dependency is required for the Billing PDF feature; the remaining changed regression classes were reproduced under the old lock and fixed. The current lock full suite now has 15 failures, zero errors: every failed test is also failing at the Phase 1 baseline.

`mpdf/mpdf ^8.3.0` is the sole direct feature dependency; it is required by `BillingPdfService`. The billing code does not require Laravel 13.46 specifically. With the old lock, 2 PDF tests fail due to missing mPDF; with the current lock, both pass. Other framework/dependency updates are not required to make billing code run based on the comparisons performed.

## a. Failing in both baseline and current (pre-existing and unrelated)

| Exact test (`Class::method`) | Probable cause |
| --- | --- |
| `ExamAnswerPageReadTest::test_student_can_stream_a_page_but_response_is_private_and_signature_free` | Private page streaming fixture/response assertion mismatch; also fails before billing. |
| `ExamAnswerPageVariantTest::test_confirm_generates_optimized_and_thumbnail_variants` | Temporary uploaded image cannot be found on the configured test disk; also fails before billing. |
| `ExamAnswerPageVariantTest::test_dispatching_the_job_twice_for_the_same_page_does_not_duplicate_variants` | Temporary uploaded image cannot be found on the configured test disk; also fails before billing. |
| `ExamAnswerPageVariantTest::test_processing_failure_never_breaks_confirm_and_the_original_stays_servable` | Temporary uploaded image cannot be found on the configured test disk; also fails before billing. |
| `ImageQuestionFlowTest::test_scan_url_never_exposes_an_absolute_filesystem_path` | Test expects the old `/storage/` URL, but the current handler returns the private API media route. |
| `NotificationsFoundationTest::test_user_can_manage_own_notification_preferences` | Synchronous test dispatch records email delivery as sent while assertion expects pending. |
| `StorageProviderInfrastructureTest::test_asset_status_and_deletion_use_registered_provider` | The tests expect Bunny as registered provider but this test configuration resolves local storage. |
| `StorageProviderInfrastructureTest::test_upload_intent_creates_pending_asset_session_and_generated_storage_key` | The tests expect Bunny as registered provider but this test configuration resolves local storage. |
| `StudentCoursesTest::test_cross_tenant_access_is_rejected` | Registration test fixture omits email now required by validation. |
| `StudentCoursesTest::test_multiple_enrollments_in_same_course_are_deduplicated_by_course` | Registration test fixture omits email now required by validation. |
| `StudentCoursesTest::test_student_sees_enrolled_courses_after_purchase` | Registration test fixture omits email now required by validation. |
| `StudentCoursesTest::test_student_with_no_enrollments_gets_empty_list` | Registration test fixture omits email now required by validation. |
| `StudentJourneyDashboardTest::test_enrollment_check_reports_true_after_purchase` | Registration test fixture omits email now required by validation. |
| `StudentJourneyDashboardTest::test_student_can_access_dashboard_after_public_purchase` | Registration test fixture omits email now required by validation. |
| `StudentJourneyDashboardTest::test_student_role_is_assigned_on_public_registration` | Registration test fixture omits email now required by validation. |

## b. Failing only in current after fixes

- **None.**

The initial current run had 11 current-only cases; all were fixed. They were not dependency-caused: the same cases failed on current source with the old lock. Causes and attribution:

| Test | Cause / attribution |
| --- | --- |
| `AnalyticsReportingFoundationTest::test_instructor_can_view_only_assigned_course_analytics` | Other application change: default instructor role had tenant-wide `analytics.view`, overriding assigned-course filtering; removed it from instructor defaults. |
| `AuditActivityFoundationTest::test_instructor_scope_limits_audit_logs_to_assigned_courses` | Other application change: permission gate omitted existing instructor audit access; restored the scoped permission. |
| `BlogFeatureTest::test_instructor_can_upload_blog_images_to_server_storage` | Other application change: new permission-only blog gate rejected instructor role; restored instructor authorization. |
| `BlogFeatureTest::test_instructors_only_manage_their_own_articles` | Other application change: same authorization regression; per-author ownership remains enforced. |
| `PaymentGatewayIntegrationTest::test_fawaterk_paid_webhook_credits_only_a_verified_matching_invoice` | Other application change: legacy v2 invoice verification lost `/api/v2`; restored. |
| `PaymentGatewayIntegrationTest::test_fawaterk_rejects_a_paid_webhook_for_a_different_invoice_amount` | Other application change: same v2 URL regression; restored. |
| `PaymentGatewayIntegrationTest::test_fawaterk_cannot_be_resolved_as_active_without_a_webhook_secret` | Other application change: API credential had been accepted as callback verification secret; now a distinct secret is required. |
| `PaymobDirectPaymentTest::test_paymob_direct_checkout_uses_the_configured_sandbox_environment` | Other application change: referenced `paymobIntegrationIds()` helper was missing; implemented scalar/list support. |
| `StaffAccessTest::test_direct_staff_permissions_are_returned_by_me_and_internal_roles_are_hidden` | New test bug: called Eloquent `modelKeys()` on a base Collection; changed to `pluck()->all()`. |
| `StaffAccessTest::test_employee_without_permissions_can_reach_only_the_forced_password_change_gate` | Same new test bug, fixed. |
| `StaffAccessTest::test_staff_members_cannot_be_assigned_tenant_owner_role` | Same new test bug, fixed. |

## c. Failing only in the Phase 1 baseline

- `AssignmentFoundationTest::test_draft_assignment_is_hidden_and_lesson_access_is_required`
- `AssignmentFoundationTest::test_file_attachment_validates_tenant_media_ownership`
- `AssignmentFoundationTest::test_instructor_can_grade_with_feedback_result_and_completion_sync`
- `AssignmentFoundationTest::test_student_can_create_submission_attach_file_and_submit`
- `AssignmentFoundationTest::test_student_instructor_and_tenant_isolation_rules_are_enforced`
- `AuthenticationFoundationTest::test_invitation_acceptance_creates_new_global_user_and_active_membership`
- `CertificateFoundationTest::test_bank_exam_score_and_project_link_drive_manual_certificate_flow`
- `CertificateFoundationTest::test_instructor_certificate_routes_are_scoped_to_owned_courses`
- `CertificateFoundationTest::test_quiz_and_assignment_requirements_block_until_passed`
- `CertificateFoundationTest::test_rejected_application_can_be_resubmitted_with_a_new_link`
- `CertificateFoundationTest::test_rejected_requirement_review_prevents_issuance`
- `CertificateFoundationTest::test_revocation_preserves_certificate_and_verification_reports_revoked`
- `CertificateFoundationTest::test_student_can_apply_approve_view_and_verify_certificate`
- `CertificateFoundationTest::test_student_instructor_and_tenant_visibility_are_enforced`
- `CertificateFoundationTest::test_verification_uses_immutable_issuance_snapshot`
- `CommunityFoundationTest::test_banned_member_cannot_post`
- `CommunityFoundationTest::test_reactions_toggle_and_read_receipts_track_read_state`
- `CommunityFoundationTest::test_threaded_questions_support_replies_and_solving`
- `CourseAccessFoundationTest::test_lesson_inheritance_public_preview_prerequisite_scheduled_and_drip_rules`
- `CourseAccessFoundationTest::test_private_enrolled_only_and_public_course_visibility`
- `CourseSessionLifecycleTest::test_reactivation_syncs_session_enrollments_and_suspension_cancels_them_without_deleting_attendance`
- `CourseSessionLifecycleTest::test_schedule_cancel_and_reschedule_manage_reminder_dispatches`
- `CourseSessionSyncAndAttendanceTest::test_active_enrollment_syncs_to_existing_and_future_sessions_idempotently`
- `ExamAnswerPageManageTest::test_delete_is_denied_for_another_student`
- `ExamAnswerPageManageTest::test_delete_is_rejected_after_the_attempt_is_submitted`
- `ExamAnswerPageManageTest::test_deleting_the_last_page_reverts_the_answer_to_unanswered`
- `ExamAnswerPageManageTest::test_reorder_is_denied_for_another_student`
- `ExamAnswerPageManageTest::test_reorder_rejects_a_partial_or_foreign_page_list`
- `ExamAnswerPageManageTest::test_student_can_delete_a_page_and_remaining_pages_are_renumbered`
- `ExamAnswerPageManageTest::test_student_can_reorder_pages`
- `ExamAnswerPageReadTest::test_instructor_without_exam_ownership_is_denied`
- `ExamAnswerPageReadTest::test_page_belonging_to_another_question_of_the_same_attempt_is_denied`
- `ExamAnswerPageReadTest::test_page_stream_is_denied_for_another_student`
- `ExamAnswerPageReadTest::test_student_can_list_their_own_pages`
- `ExamAnswerPageReadTest::test_student_cannot_view_another_students_pages`
- `ExamAnswerPageReadTest::test_student_from_other_tenant_cannot_resolve_the_attempt`
- `ExamAnswerPageReadTest::test_teacher_can_read_pages_and_gets_the_teacher_payload`
- `ExamAnswerPageReadTest::test_teacher_from_another_tenant_is_denied_even_for_a_valid_looking_page`
- `ExamAnswerPageReadTest::test_unauthenticated_request_is_denied`
- `ExamAnswerPageUploadTest::test_confirm_is_denied_for_another_student`
- `ExamAnswerPageUploadTest::test_confirm_with_an_unknown_session_returns_404`
- `ExamAnswerPageUploadTest::test_student_can_intent_upload_and_confirm_a_page`
- `ExamBankScanCacheInvalidationTest::test_delete_question_bumps_cache_and_in_flight_session_keeps_rendering`
- `ExamConcurrencyTest::test_anti_cheat_events_stored_without_holding_attempt_lock_long`
- `ExamConcurrencyTest::test_autosave_after_submit_is_rejected`
- `ExamConcurrencyTest::test_concurrent_autosave_different_questions`
- `ExamConcurrencyTest::test_concurrent_expiration_checks_enqueue_grading_only_once`
- `ExamConcurrencyTest::test_cross_tenant_attempt_is_rejected`
- `ExamConcurrencyTest::test_different_users_start_same_exam_without_shared_lock_conflict`
- `ExamConcurrencyTest::test_duplicate_active_attempt_remains_impossible_for_same_user`
- `ExamConcurrencyTest::test_existing_submitted_attempt_allows_a_new_start`
- `ExamConcurrencyTest::test_expired_attempt_autosave_is_rejected_and_finalized`
- `ExamConcurrencyTest::test_grading_job_finalizes_attempt_and_is_idempotent`
- `ExamConcurrencyTest::test_grading_job_release_freeze_on_failure`
- `ExamConcurrencyTest::test_oversized_anti_cheat_payload_is_truncated`
- `ExamConcurrencyTest::test_read_path_expired_attempt_is_claimed_and_queued_not_graded_inline`
- `ExamConcurrencyTest::test_repeated_autosave_same_answer_is_idempotent`
- `ExamConcurrencyTest::test_same_user_starting_twice_is_idempotent`
- `ExamConcurrencyTest::test_submit_once_and_idempotent_twice`
- `ExamEntryFoundationTest::test_draft_exam_is_unavailable`
- `ExamEntryFoundationTest::test_enrolled_student_can_view_available_exam_entry`
- `ExamEntryFoundationTest::test_exam_entry_for_lesson_without_exam_returns_exam_exists_false`
- `ExamEntryFoundationTest::test_exam_entry_is_locked_when_attempts_are_exhausted`
- `ExamEntryFoundationTest::test_exam_entry_tracks_attempts_remaining_and_best_score`
- `ExamManualGradingTest::test_auto_graded_essay_is_not_gradeable`
- `ExamManualGradingTest::test_cannot_grade_answer_before_attempt_is_submitted`
- `ExamManualGradingTest::test_feedback_is_optional_and_nullable`
- `ExamManualGradingTest::test_grade_succeeds_after_submit_following_rejected_early_grade`
- `ExamManualGradingTest::test_grading_overview_is_empty_for_students`
- `ExamManualGradingTest::test_grading_overview_lists_exam_with_pending_count`
- `ExamManualGradingTest::test_instructor_can_only_list_and_grade_answers_for_exams_they_created`
- `ExamManualGradingTest::test_instructor_without_exam_ownership_cannot_grade`
- `ExamManualGradingTest::test_manual_score_validation_caps_at_question_points`
- `ExamManualGradingTest::test_non_essay_answer_cannot_be_manually_graded`
- `ExamManualGradingTest::test_pending_review_queue_includes_partially_graded_answers`
- `ExamManualGradingTest::test_pending_review_queue_lists_ungraded_essay_answers_only`
- `ExamManualGradingTest::test_queue_is_denied_for_students_and_foreign_teachers`
- `ExamManualGradingTest::test_regrade_replaces_previous_grade_and_recalculates`
- `ExamManualGradingTest::test_student_cannot_grade_their_own_answer`
- `ExamManualGradingTest::test_teacher_from_another_tenant_cannot_grade`
- `ExamManualGradingTest::test_teacher_grades_an_essay_and_attempt_totals_recalculate`
- `ExamManualGradingTest::test_teacher_grades_expired_in_progress_attempt_and_it_finalizes`
- `ExamManualGradingTest::test_teacher_grades_frozen_grading_attempt_and_later_job_is_a_noop`
- `ExamManualGradingTest::test_two_graders_on_different_answers_of_same_attempt_no_lost_update`
- `ExamManualGradingTest::test_unauthenticated_grade_is_denied`
- `ExamResultReviewTest::test_history_lists_attempts_in_order`
- `ExamResultReviewTest::test_partial_submission_marks_skips_and_wrongs`
- `ExamResultReviewTest::test_practice_attempt_reports_source_comparison`
- `ExamResultReviewTest::test_practice_endpoint_starts_a_subset_practice_attempt`
- `ExamResultReviewTest::test_practice_from_a_perfect_attempt_is_rejected`
- `ExamResultReviewTest::test_result_hides_correct_answers_when_exam_forbids_it`
- `ExamResultReviewTest::test_result_is_isolated_to_owner_and_tenant`
- `ExamResultReviewTest::test_result_of_an_in_progress_attempt_is_rejected`
- `ExamResultReviewTest::test_result_returns_summary_statistics_and_review`
- `ExamResultReviewTest::test_result_reveals_numeric_answer_key_schema_in_review`
- `ExamResultReviewTest::test_result_reveals_numeric_correct_answers_in_review`
- `ExamSessionFoundationTest::test_active_attempt_hides_attempt_when_exam_is_not_published`
- `ExamSessionFoundationTest::test_active_attempt_hides_attempt_with_expired_timer`
- `ExamSessionFoundationTest::test_active_attempt_hides_submitted_attempt`
- `ExamSessionFoundationTest::test_active_attempt_is_isolated_per_user_and_tenant`
- `ExamSessionFoundationTest::test_active_attempt_returns_null_when_none_running`
- `ExamSessionFoundationTest::test_active_attempt_returns_the_running_attempt_with_exam_title`
- `ExamSessionFoundationTest::test_answer_save_after_expiry_auto_submits_and_rejects`
- `ExamSessionFoundationTest::test_answer_save_is_rejected_after_submission`
- `ExamSessionFoundationTest::test_attempt_limit_is_enforced_on_start`
- `ExamSessionFoundationTest::test_current_attempt_is_never_a_duplicate`
- `ExamSessionFoundationTest::test_current_endpoint_returns_null_then_the_attempt`
- `ExamSessionFoundationTest::test_double_submit_is_idempotent`
- `ExamSessionFoundationTest::test_exam_with_numeric_questions_can_start_and_is_graded_with_tolerance`
- `ExamSessionFoundationTest::test_expired_attempt_is_auto_submitted_on_load`
- `ExamSessionFoundationTest::test_numeric_question_with_ui_answer_key_schema_is_graded_with_tolerance`
- `ExamSessionFoundationTest::test_partial_submission_is_scored_accordingly`
- `ExamSessionFoundationTest::test_progress_save_after_expiry_auto_submits_and_rejects`
- `ExamSessionFoundationTest::test_progress_save_is_rejected_after_submission`
- `ExamSessionFoundationTest::test_saving_an_invalid_answer_is_rejected`
- `ExamSessionFoundationTest::test_second_attempt_is_marked_practice`
- `ExamSessionFoundationTest::test_session_does_not_leak_correct_answers`
- `ExamSessionFoundationTest::test_session_is_owner_and_tenant_isolated`
- `ExamSessionFoundationTest::test_start_after_expiry_finalizes_and_creates_a_single_new_attempt`
- `ExamSessionFoundationTest::test_start_resumes_existing_in_progress_attempt`
- `ExamSessionFoundationTest::test_student_can_save_and_update_an_answer`
- `ExamSessionFoundationTest::test_student_can_save_progress_and_anti_cheat_events`
- `ExamSessionFoundationTest::test_student_can_start_an_exam_session`
- `ExamSessionFoundationTest::test_submit_grades_the_attempt_and_marks_it_official`
- `ExamSessionFoundationTest::test_submitted_session_cannot_be_modified_by_another_student`
- `ExamSessionFoundationTest::test_submitted_session_reveals_correct_answers_when_allowed`
- `InstructorCourseAuthorizationTest::test_explicit_co_instructor_can_access_course_but_other_paths_remain_restricted`
- `InstructorCourseAuthorizationTest::test_feature_disabled_explicit_reassignment_revokes_legacy_instructor_access`
- `InstructorCourseAuthorizationTest::test_feature_disabled_legacy_instructor_creator_routes_remain_unchanged`
- `NotificationsFoundationTest::test_enrollment_emits_notification_event_without_new_workflow`
- `NotificationsFoundationTest::test_notification_events_are_idempotent_and_strip_sensitive_payload_fields`
- `NotificationsFoundationTest::test_notification_ownership_and_tenant_isolation_are_enforced`
- `NotificationsFoundationTest::test_user_can_list_read_and_archive_own_notifications`
- `P2PaginationAndNPlusOneTest::test_community_notifications_are_prefix_filtered_and_paginated`
- `P2PaginationAndNPlusOneTest::test_notifications_list_is_paginated_and_bounded`
- `PublicCoursePurchaseTest::test_student_can_enroll_for_free_public_course_without_balance`
- `PublicCoursePurchaseTest::test_student_can_purchase_a_paid_public_course_with_wallet`
- `PublicCoursePurchaseTest::test_student_cannot_be_charged_twice_for_the_same_course`
- `QuizFoundationTest::test_authorization_student_isolation_instructor_restrictions_and_tenant_isolation`
- `QuizFoundationTest::test_best_score_is_preserved_after_lower_second_attempt`
- `QuizFoundationTest::test_draft_quiz_is_hidden_and_lesson_access_is_required_for_attempts`
- `QuizFoundationTest::test_student_attempt_grading_pass_fail_result_and_attempt_limit`
- `StudentDashboardTest::test_student_dashboard_returns_aggregated_learning_data`
- `StudentJourneyDashboardTest::test_tenant_owner_can_access_dashboard_after_purchase`
- `StudentLearningFoundationTest::test_admin_can_enroll_student_and_duplicate_active_enrollment_is_prevented`
- `StudentLearningFoundationTest::test_enrollment_status_transitions_are_controlled`
- `StudentLearningFoundationTest::test_instructor_can_view_assigned_course_enrollments_and_student_progress`
- `StudentLearningFoundationTest::test_learning_routes_are_tenant_isolated`
- `StudentLearningFoundationTest::test_student_can_create_update_and_complete_own_lesson_progress`
- `StudentLearningFoundationTest::test_students_are_isolated_from_other_students_progress`
- `StudentLearningFoundationTest::test_unauthorized_users_cannot_manage_enrollments_or_progress`
- `VideoPlaybackFoundationTest::test_progress_updates_synchronize_lesson_progress_and_completion`

## Flakiness

No spontaneous flaky test was observed. The different baseline results before/after setting `APP_KEY` came from distinct environment setup, so they are not treated as flaky. After matching the key, the 15 final failures overlap with the pre-Phase 1 baseline. The 11 current-only failures changed to passing only after their explicit code/test fixes.

## Composer audit and package changes

`composer audit --no-interaction` on the pre-upgrade lock exited 1: 78 advisories affecting 11 packages: `guzzlehttp/guzzle` (11), `guzzlehttp/psr7` (1), `laravel/framework` (34), `league/commonmark` (15), `league/flysystem` (1), `nesbot/carbon` (2), `symfony/http-foundation` (6), `symfony/http-kernel` (2), `symfony/mailer` (2), `symfony/mime` (1), `symfony/routing` (3). Current audit exited 0, no advisories.

The lock diff updates about 78 package entries including Laravel `13.17.0 -> 13.46.0`, Guzzle `7.12.3 -> 8.7.0`, Symfony `8.1 -> 8.2.1`, and PHPUnit `12.5.30 -> 12.5.48`, and adds mPDF `8.3.2` plus its dependencies. The old lock remains exposed to the advisory counts above.

## Branch separation decision

I did **not** create `deps/security-updates` or `feature/billing`. The upgrade lives in `e3955510`, a 266-file mixed commit spanning Billing, unrelated permission/auth/payment changes, tests, UI work, and dependency files. Its parent already includes Phase 2 work. Reconstructing a two-branch split by cherry-picking or manually selecting files is not safe without a reviewed manifest of which non-Billing changes belong to each branch; it could omit coupled routes, migrations, or compatibility fixes. No shared history was rewritten and no force-push occurred.

Safe follow-up: review a curated manifest from `5a62ab49`, first produce a dependency-only commit (including the direct mPDF dependency), then a Billing commit based on it. Recommended order after review: deploy dependency/security update, smoke-test login, uploads/media and existing payments; then deploy Billing with shadow mode and smoke-test manual top-up, receipt privacy, PDF generation, scheduler and queue. This is only a recommendation; nothing was deployed.
