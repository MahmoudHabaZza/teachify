<?php

use App\Http\Controllers\Api\Platform\BunnyCenter\BunnyCenterController;
use App\Http\Controllers\Api\Platform\BunnyCenter\BunnyBillingController;
use App\Http\Controllers\Api\Platform\BunnyUsageAdminController;
use App\Http\Controllers\Api\Platform\PlatformAuthController;
use App\Http\Controllers\Api\Platform\PlatformPlanController;
use App\Http\Controllers\Api\Platform\Usage\UsageController;
use App\Http\Controllers\Api\v1\Access\CourseAccessController;
use App\Http\Controllers\Api\v1\Access\LessonAccessController;
use App\Http\Controllers\Api\v1\Access\MatrixController;
use App\Http\Controllers\Api\v1\Analytics\CourseAnalyticsController;
use App\Http\Controllers\Api\v1\Analytics\LearnerAnalyticsController;
use App\Http\Controllers\Api\v1\Analytics\TenantAnalyticsController;
use App\Http\Controllers\Api\v1\Assignments\AssignmentGradingController;
use App\Http\Controllers\Api\v1\Assignments\AssignmentResultController;
use App\Http\Controllers\Api\v1\Assignments\AssignmentSubmissionController;
use App\Http\Controllers\Api\v1\Assignments\LessonAssignmentController;
use App\Http\Controllers\Api\v1\Audit\ActivityLogController;
use App\Http\Controllers\Api\v1\Audit\AuditLogController;
use App\Http\Controllers\Api\v1\Audit\PlatformAuditController;
use App\Http\Controllers\Api\v1\Auth\AuthController;
use App\Http\Controllers\Api\v1\Auth\CurrentUserController;
use App\Http\Controllers\Api\v1\Auth\InvitationController;
use App\Http\Controllers\Api\v1\Auth\PasswordResetController;
use App\Http\Controllers\Api\v1\Auth\RoleController;
use App\Http\Controllers\Api\v1\Auth\StaffAccessController;
use App\Http\Controllers\Api\v1\Auth\TenantUserController;
use App\Http\Controllers\Api\v1\Blog\BlogController;
use App\Http\Controllers\Api\v1\Certificates\CertificateApplicationController;
use App\Http\Controllers\Api\v1\Certificates\CertificateController;
use App\Http\Controllers\Api\v1\Certificates\CertificateTemplateController;
use App\Http\Controllers\Api\v1\Certificates\CertificateVerificationController;
use App\Http\Controllers\Api\v1\Certificates\CourseCertificateRuleController;
use App\Http\Controllers\Api\v1\Community\ClientDiagnosticsController;
use App\Http\Controllers\Api\v1\Community\CommunityAnnouncementController;
use App\Http\Controllers\Api\v1\Community\CommunityBookmarkController;
use App\Http\Controllers\Api\v1\Community\CommunityChannelController;
use App\Http\Controllers\Api\v1\Community\CommunityGamificationController;
use App\Http\Controllers\Api\v1\Community\CommunityMessageController;
use App\Http\Controllers\Api\v1\Community\CommunityModerationController;
use App\Http\Controllers\Api\v1\Community\CommunityNotificationController;
use App\Http\Controllers\Api\v1\Community\CommunityPresenceController;
use App\Http\Controllers\Api\v1\Community\CommunityReactionController;
use App\Http\Controllers\Api\v1\Community\CommunitySearchController;
use App\Http\Controllers\Api\v1\Community\CommunityStatsController;
use App\Http\Controllers\Api\v1\Community\CommunityThreadController;
use App\Http\Controllers\Api\v1\Courses\CategoryController;
use App\Http\Controllers\Api\v1\Courses\CourseController;
use App\Http\Controllers\Api\v1\Courses\CourseInstructorController;
use App\Http\Controllers\Api\v1\Courses\CourseLessonController;
use App\Http\Controllers\Api\v1\Courses\CourseModuleController;
use App\Http\Controllers\Api\v1\Courses\CourseSectionController;
use App\Http\Controllers\Api\v1\Courses\CourseSettingController;
use App\Http\Controllers\Api\v1\Courses\LessonFileController;
use App\Http\Controllers\Api\v1\Courses\LessonTextController;
use App\Http\Controllers\Api\v1\Courses\LessonVideoController;
use App\Http\Controllers\Api\v1\Courses\TagController;
use App\Http\Controllers\Api\v1\Sessions\CourseSessionController;
use App\Http\Controllers\Api\v1\Sessions\SessionAttendanceController;
use App\Http\Controllers\Api\v1\Discussions\DiscussionPostController;
use App\Http\Controllers\Api\v1\Discussions\DiscussionReportController;
use App\Http\Controllers\Api\v1\Discussions\DiscussionThreadController;
use App\Http\Controllers\Api\v1\ExamBank\ExamAnalyticsController;
use App\Http\Controllers\Api\v1\ExamBank\ExamAnswerPageManageController;
use App\Http\Controllers\Api\v1\ExamBank\ExamAnswerPageReadController;
use App\Http\Controllers\Api\v1\ExamBank\ExamAnswerPageUploadController;
use App\Http\Controllers\Api\v1\ExamBank\ExamController;
use App\Http\Controllers\Api\v1\ExamBank\ExamEntryController;
use App\Http\Controllers\Api\v1\ExamBank\ExamManualGradingController;
use App\Http\Controllers\Api\v1\ExamBank\ExamResultController;
use App\Http\Controllers\Api\v1\ExamBank\ExamSessionController;
use App\Http\Controllers\Api\v1\ExamBank\QuestionBankController;
use App\Http\Controllers\Api\v1\ExamBank\QuestionCategoryController;
use App\Http\Controllers\Api\v1\ExamBank\QuestionController;
use App\Http\Controllers\Api\v1\ExamBank\ScannedQuestionController;
use App\Http\Controllers\Api\v1\HealthController;
use App\Http\Controllers\Api\v1\Instructor\InstructorAuthController;
use App\Http\Controllers\Api\v1\Instructor\InstructorCertificateController;
use App\Http\Controllers\Api\v1\Instructor\InstructorController;
use App\Http\Controllers\Api\v1\Instructor\InstructorWorkspaceController;
use App\Http\Controllers\Api\v1\Integrations\BunnyWebhookController;
use App\Http\Controllers\Api\v1\Integrations\TenantWhatsAppIntegrationController;
use App\Http\Controllers\Api\v1\Integrations\TenantGoogleAuthSettingsController;
use App\Http\Controllers\Api\v1\Integrations\TenantMailSettingsController;
use App\Http\Controllers\Api\v1\Integrations\WhatsAppWebhookController;
use App\Http\Controllers\Api\v1\Learning\CompletionController;
use App\Http\Controllers\Api\v1\Learning\EnrollmentController;
use App\Http\Controllers\Api\v1\Learning\LessonBookmarkController;
use App\Http\Controllers\Api\v1\Learning\LessonNoteController;
use App\Http\Controllers\Api\v1\Learning\ProgressController;
use App\Http\Controllers\Api\v1\Media\MediaLibraryController;
use App\Http\Controllers\Api\v1\Media\MediaLibraryFolderController;
use App\Http\Controllers\Api\v1\Media\MediaLibraryMetricsController;
use App\Http\Controllers\Api\v1\Media\MediaLibraryUploadController;
use App\Http\Controllers\Api\v1\Media\MediaProxyController;
use App\Http\Controllers\Api\v1\Media\MediaUploadController;
use App\Http\Controllers\Api\v1\Media\VideoPlaybackController;
use App\Http\Controllers\Api\v1\Media\VideoStatusController;
use App\Http\Controllers\Api\v1\Media\VideoUploadController;
use App\Http\Controllers\Api\v1\Notifications\NotificationController;
use App\Http\Controllers\Api\v1\Notifications\NotificationPreferenceController;
use App\Http\Controllers\Api\v1\Notifications\NotificationTemplateController;
use App\Http\Controllers\Api\v1\Payments\FawaterkWebhookController;
use App\Http\Controllers\Api\v1\Payments\PaymentGatewayController;
use App\Http\Controllers\Api\v1\Payments\PaymentLogController;
use App\Http\Controllers\Api\v1\Payments\PaymobWebhookController;
use App\Http\Controllers\Api\v1\Payments\PayPalReturnController;
use App\Http\Controllers\Api\v1\Platform\PlatformAdminController;
use App\Http\Controllers\Api\v1\Platform\PlatformBunnySettingController;
use App\Http\Controllers\Api\v1\Platform\PlatformDomainCheckController;
use App\Http\Controllers\Api\v1\Platform\PlatformDomainController;
use App\Http\Controllers\Api\v1\Platform\PlatformStatsController;
use App\Http\Controllers\Api\v1\Platform\TenantController;
use App\Http\Controllers\Api\v1\Platform\BillingWalletController;
use App\Http\Controllers\Api\v1\Platform\TenantDomainController;
use App\Http\Controllers\Api\v1\Platform\TenantIntegrationController;
use App\Http\Controllers\Api\v1\Platform\TenantSettingController;
use App\Http\Controllers\Api\v1\Public\DirectCoursePaymentController;
use App\Http\Controllers\Api\v1\Public\PublicCourseController;
use App\Http\Controllers\Api\v1\Public\PublicCourseLessonFileController;
use App\Http\Controllers\Api\v1\Public\PublicCourseLessonVideoController;
use App\Http\Controllers\Api\v1\Public\PublicCoursePurchaseController;
use App\Http\Controllers\Api\v1\Public\PublicEnrollmentCheckController;
use App\Http\Controllers\Api\v1\Public\PublicInstructorController;
use App\Http\Controllers\Api\v1\Public\PublicTranslationController;
use App\Http\Controllers\Api\v1\PublicAboutController;
use App\Http\Controllers\Api\v1\PublicCommunitySectionController;
use App\Http\Controllers\Api\v1\PublicCoursesPageController;
use App\Http\Controllers\Api\v1\PublicEducationalStageController;
use App\Http\Controllers\Api\v1\PublicFooterController;
use App\Http\Controllers\Api\v1\PublicHeroController;
use App\Http\Controllers\Api\v1\PublicLegalController;
use App\Http\Controllers\Api\v1\PublicNewsController;
use App\Http\Controllers\Api\v1\PublicSeoContentController;
use App\Http\Controllers\Api\v1\PublicGoogleAuthController;
use App\Http\Controllers\Api\v1\PublicEmailVerificationController;
use App\Http\Controllers\Api\v1\PublicStudentRegisterController;
use App\Http\Controllers\Api\v1\PublicTenantController;
use App\Http\Controllers\Api\v1\TranslationController;
use App\Http\Controllers\Api\v1\PublicWhyChooseUsController;
use App\Http\Controllers\Api\v1\Quizzes\LessonQuizController;
use App\Http\Controllers\Api\v1\Quizzes\QuizAttemptController;
use App\Http\Controllers\Api\v1\Quizzes\QuizQuestionController;
use App\Http\Controllers\Api\v1\Quizzes\QuizResultController;
use App\Http\Controllers\Api\v1\Seo\SeoContentController;
use App\Http\Controllers\Api\v1\Seo\SeoKeywordController;
use App\Http\Controllers\Api\v1\Seo\SeoLinkSearchController;
use App\Http\Controllers\Api\v1\Seo\SeoOverviewController;
use App\Http\Controllers\Api\v1\Seo\SeoSettingController;
use App\Http\Controllers\Api\v1\StudentController;
use App\Http\Controllers\Api\v1\StudentCourseController;
use App\Http\Controllers\Api\v1\StudentDashboardController;
use App\Http\Controllers\Api\v1\StudentProfileController;
use App\Http\Controllers\Api\v1\StudentSettingsController;
use App\Http\Controllers\Api\v1\TeacherDashboardController;
use App\Http\Controllers\Api\v1\TeacherPaymentHistoryController;
use App\Http\Controllers\Api\v1\Tenant\EducationFeaturesController;
use App\Http\Controllers\Api\v1\Tenant\EducationalStageController;
use App\Http\Controllers\Api\v1\Tenant\NewsController;
use App\Http\Controllers\Api\v1\Tenant\RechargeCodeController;
use App\Http\Controllers\Api\v1\Tenant\SubjectController;
use App\Http\Controllers\Api\v1\Tenant\TenantAuthController;
use App\Http\Controllers\Api\v1\Tenant\TenantServiceController;
use App\Http\Controllers\Api\v1\Tenant\TenantProjectController;
use App\Http\Controllers\Api\v1\Wallet\WalletController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::prefix('platform')->group(function () {
    Route::prefix('auth')->group(function () {
        Route::post('/login', [PlatformAuthController::class, 'login'])->middleware('throttle:platform-login');

        Route::middleware(['auth:sanctum', 'platform.token', 'platform.admin'])->group(function () {
            Route::post('/logout', [PlatformAuthController::class, 'logout']);
            Route::get('/me', [PlatformAuthController::class, 'me']);
        });
    });
});

Route::prefix('v1')->group(function () {
    Route::post('/translation/batch', [TranslationController::class, 'batch'])
        ->middleware('throttle:30,1');

    Route::prefix('tenant')->group(function () {
        Route::prefix('auth')->group(function () {
            Route::post('/login', [TenantAuthController::class, 'login'])->middleware('throttle:tenant-login');
            Route::post('/refresh', [TenantAuthController::class, 'refresh'])->middleware('throttle:tenant-refresh');
            Route::post('/forgot-password', [TenantAuthController::class, 'forgotPassword'])->middleware('throttle:5,1');
            Route::post('/reset-password', [TenantAuthController::class, 'resetPassword'])->middleware('throttle:5,1');

            Route::middleware(['auth:sanctum', 'tenant.membership'])->group(function () {
                Route::post('/logout', [TenantAuthController::class, 'logout']);
                Route::get('/me', [TenantAuthController::class, 'me']);
                Route::post('/change-password', [TenantAuthController::class, 'changePassword'])->middleware('throttle:10,1');
            });
        });
    });

    Route::prefix('instructor/auth')->name('instructor.auth.')->group(function () {
        Route::post('/login', [InstructorAuthController::class, 'login'])
            ->middleware('throttle:tenant-login')
            ->name('login');
        Route::post('/refresh', [InstructorAuthController::class, 'refresh'])
            ->middleware('throttle:tenant-refresh')
            ->name('refresh');
        Route::middleware(['auth:sanctum', 'instructor.context'])->group(function () {
            Route::get('/me', [InstructorAuthController::class, 'me'])->name('me');
            Route::put('/profile', [InstructorAuthController::class, 'updateProfile'])->name('profile');
            Route::post('/change-password', [InstructorAuthController::class, 'changePassword'])
                ->middleware('throttle:10,1')
                ->name('change-password');
            Route::post('/logout', [InstructorAuthController::class, 'logout'])->name('logout');
        });
    });

    Route::prefix('instructor')->middleware(['auth:sanctum', 'instructor.context'])->group(function () {
        // Instructor credentials are intentionally blocked from the regular
        // tenant.membership group, so expose the own-inbox endpoints here too.
        Route::get('/notifications', [NotificationController::class, 'index']);
        Route::get('/notifications/unread', [NotificationController::class, 'unread']);
        Route::patch('/notifications/{notification}/read', [NotificationController::class, 'read']);
        Route::patch('/notifications/{notification}/archive', [NotificationController::class, 'archive']);

        Route::post('/blog/manage/upload-image', [BlogController::class, 'uploadImage'])->middleware('throttle:30,1');
        Route::get('/blog/manage', [BlogController::class, 'manageIndex']);
        Route::post('/blog/manage', [BlogController::class, 'store']);
        Route::get('/blog/manage/{post}', [BlogController::class, 'manageShow'])->whereNumber('post');
        Route::put('/blog/manage/{post}', [BlogController::class, 'update'])->whereNumber('post');
        Route::delete('/blog/manage/{post}', [BlogController::class, 'destroy'])->whereNumber('post');
        Route::get('/workspace', [InstructorWorkspaceController::class, 'dashboard']);
        Route::get('/course-lookups', [InstructorWorkspaceController::class, 'courseLookups']);
        Route::post('/media-library/upload/file', [MediaLibraryUploadController::class, 'uploadFile']);
        Route::get('/students', [InstructorWorkspaceController::class, 'students']);
        Route::get('/students/metrics', [InstructorWorkspaceController::class, 'studentMetrics']);
        Route::get('/exams', [InstructorWorkspaceController::class, 'exams']);
        Route::get('/certificates/templates', [InstructorCertificateController::class, 'templates']);
        Route::get('/certificates/applications', [InstructorCertificateController::class, 'applications']);
        Route::post('/certificates/applications/{application}/approve', [InstructorCertificateController::class, 'approve']);
        Route::post('/certificates/applications/{application}/reject', [InstructorCertificateController::class, 'reject']);
        Route::get('/courses/{course}/certificate-rule', [InstructorCertificateController::class, 'showRule']);
        Route::put('/courses/{course}/certificate-rule', [InstructorCertificateController::class, 'updateRule']);
        Route::prefix('exam-bank')->name('instructor.exam-bank.')->group(function () {
            Route::get('/exams/{exam}/grading-queue', [ExamManualGradingController::class, 'pendingQueue']);
            Route::get('/exam-attempts/{attempt}/answers/{examQuestion}/pages', [ExamAnswerPageReadController::class, 'index'])
                ->name('answer-pages.index');
            Route::get('/exam-attempts/{attempt}/answers/{examQuestion}/pages/{page}', [ExamAnswerPageReadController::class, 'show'])
                ->name('answer-pages.show');
            Route::get('/exams/metrics', [ExamController::class, 'metrics']);
            Route::get('/exams/recent', [ExamController::class, 'recent']);
            Route::get('/exams/pinned', [ExamController::class, 'pinned']);
            Route::get('/exams/favorites', [ExamController::class, 'favorites']);
            Route::post('/exams/bulk/delete', [ExamController::class, 'bulkDelete']);
            Route::post('/exams/bulk/restore', [ExamController::class, 'bulkRestore']);
            Route::post('/exams/bulk/duplicate', [ExamController::class, 'bulkDuplicate']);
            Route::post('/exams/bulk/archive', [ExamController::class, 'bulkArchive']);
            Route::post('/exams/bulk/publish', [ExamController::class, 'bulkPublish']);
            Route::get('/exams/{exam}/questions', [ExamController::class, 'questions']);
            Route::post('/exams/{exam}/questions', [ExamController::class, 'addQuestion']);
            Route::put('/exams/{exam}/questions', [ExamController::class, 'setQuestions']);
            Route::post('/exams/{exam}/questions/reorder', [ExamController::class, 'reorderQuestions']);
            Route::put('/exams/{exam}/questions/{question}', [ExamController::class, 'updateQuestionLink']);
            Route::delete('/exams/{exam}/questions/{question}', [ExamController::class, 'removeQuestion']);
            Route::patch('/exams/{exam}/status', [ExamController::class, 'updateStatus']);
            Route::patch('/exams/{exam}/publish', [ExamController::class, 'publish']);
            Route::patch('/exams/{exam}/archive', [ExamController::class, 'archive']);
            Route::post('/exams/{exam}/restore', [ExamController::class, 'restore']);
            Route::post('/exams/{exam}/duplicate', [ExamController::class, 'duplicate']);
            Route::post('/exams/{exam}/pin', [ExamController::class, 'togglePinned']);
            Route::post('/exams/{exam}/feature', [ExamController::class, 'toggleFeatured']);
            Route::post('/exams/{exam}/favorite', [ExamController::class, 'toggleFavorite']);
            Route::get('/exams/{exam}/analytics', [ExamAnalyticsController::class, 'exam']);
            Route::apiResource('exams', ExamController::class);

            Route::get('/questions/metrics', [QuestionController::class, 'metrics']);
            Route::post('/questions/bulk/delete', [QuestionController::class, 'bulkDelete']);
            Route::post('/questions/bulk/restore', [QuestionController::class, 'bulkRestore']);
            Route::post('/questions/bulk/duplicate', [QuestionController::class, 'bulkDuplicate']);
            Route::post('/questions/bulk/archive', [QuestionController::class, 'bulkArchive']);
            Route::post('/questions/bulk/move-category', [QuestionController::class, 'bulkMoveCategory']);
            Route::post('/questions/{question}/scan', [ScannedQuestionController::class, 'store']);
            Route::delete('/questions/{question}/scan', [ScannedQuestionController::class, 'destroy']);
            Route::apiResource('questions', QuestionController::class);

            Route::get('/categories/tree', [QuestionCategoryController::class, 'tree']);
            Route::get('/categories', [QuestionCategoryController::class, 'index']);
            Route::get('/banks', [QuestionBankController::class, 'index']);
            Route::get('/analytics/overview', [ExamAnalyticsController::class, 'overview']);
        });
        Route::get('/grading/queue', [InstructorWorkspaceController::class, 'gradingQueue']);
        Route::get('/grading/exam-answers', [InstructorWorkspaceController::class, 'examGradingQueue']);
        Route::get('/grading/overview', [ExamManualGradingController::class, 'overview']);
        Route::put('/grading/exam-attempts/{attempt}/answers/{answer}', [InstructorWorkspaceController::class, 'gradeExamAnswer'])
            ->middleware('throttle:60,1');
        Route::get('/media-library/assets', [MediaLibraryController::class, 'index']);
        Route::get('/media-library/assets/{id}', [MediaLibraryController::class, 'show']);
        Route::put('/media-library/assets/{id}', [MediaLibraryController::class, 'update']);
        Route::delete('/media-library/assets/{id}', [MediaLibraryController::class, 'destroy']);
        Route::post('/media-library/assets/{id}/restore', [MediaLibraryController::class, 'restore']);
        Route::post('/media-library/assets/{id}/duplicate', [MediaLibraryController::class, 'duplicate']);
        Route::put('/media-library/assets/{id}/rename', [MediaLibraryController::class, 'rename']);
        Route::put('/media-library/assets/{id}/move', [MediaLibraryController::class, 'move']);
        Route::post('/media-library/assets/{id}/favorite', [MediaLibraryController::class, 'favorite']);
        Route::post('/media-library/assets/{id}/pin', [MediaLibraryController::class, 'pin']);
        Route::post('/media-library/assets/{id}/archive', [MediaLibraryController::class, 'archiveAsset']);
        Route::post('/media-library/assets/bulk/delete', [MediaLibraryController::class, 'bulkDelete']);
        Route::post('/media-library/assets/bulk/restore', [MediaLibraryController::class, 'bulkRestore']);
        Route::post('/media-library/assets/bulk/move', [MediaLibraryController::class, 'bulkMove']);
        Route::post('/media-library/assets/bulk/tag', [MediaLibraryController::class, 'bulkTag']);
        Route::get('/media-library/folders/tree', [MediaLibraryFolderController::class, 'tree']);
        Route::get('/media-library/folders', [MediaLibraryFolderController::class, 'index']);
        Route::post('/media-library/folders', [MediaLibraryFolderController::class, 'store']);
        Route::get('/media-library/folders/{id}', [MediaLibraryFolderController::class, 'show']);
        Route::put('/media-library/folders/{id}', [MediaLibraryFolderController::class, 'update']);
        Route::put('/media-library/folders/{id}/move', [MediaLibraryFolderController::class, 'move']);
        Route::delete('/media-library/folders/{id}', [MediaLibraryFolderController::class, 'destroy']);
        Route::get('/media-library/folders/{id}/breadcrumbs', [MediaLibraryFolderController::class, 'breadcrumbs']);
        Route::get('/media-library/metrics', [MediaLibraryMetricsController::class, 'index']);
        Route::get('/media-library/storage', [MediaLibraryMetricsController::class, 'storage']);
        Route::get('/media-library/recent', [MediaLibraryMetricsController::class, 'recent']);
        Route::get('/media-library/upload/balance', [MediaLibraryUploadController::class, 'uploadBalance']);
        Route::post('/media-library/upload/intent', [MediaLibraryUploadController::class, 'uploadIntent'])->middleware('billing.restriction:upload');
        Route::post('/media-library/upload/{session}/confirm', [MediaLibraryUploadController::class, 'confirmUpload'])->middleware('billing.restriction:upload');
        Route::post('/media-library/upload/file', [MediaLibraryUploadController::class, 'uploadFile'])->middleware('billing.restriction:upload');
        Route::put('/media-library/upload/local/{session}', [MediaLibraryUploadController::class, 'uploadLocalBytes'])->middleware('billing.restriction:upload');
        Route::post('/media-library/upload/resumable/intent', [MediaLibraryUploadController::class, 'resumableIntent'])->middleware('billing.restriction:upload');
        Route::put('/media-library/upload/resumable/{session}/chunk', [MediaLibraryUploadController::class, 'resumableChunk'])
            ->withoutMiddleware('throttle:api')
            ->middleware(['throttle:resumable-upload','billing.restriction:upload']);
        Route::get('/media-library/upload/resumable/{session}/resume', [MediaLibraryUploadController::class, 'resumableResume']);
        Route::post('/media-library/upload/resumable/{session}/finalize', [MediaLibraryUploadController::class, 'resumableFinalize'])->middleware('billing.restriction:upload');
        Route::post('/media-library/upload/{session}/cancel', [MediaLibraryUploadController::class, 'cancelSession']);
        Route::get('/media-library/assets/{asset}/status', [MediaLibraryUploadController::class, 'status']);
        Route::get('/media-library/assets/{asset}/signed-url', [MediaLibraryUploadController::class, 'signedUrl'])->middleware('billing.restriction:playback');

        Route::get('/courses', [CourseController::class, 'index']);
        Route::post('/courses', [CourseController::class, 'store']);
        Route::get('/courses/metrics', [CourseController::class, 'metrics']);
        Route::get('/courses/export', [CourseController::class, 'export']);
        Route::get('/courses/{course}', [CourseController::class, 'show']);
        Route::put('/courses/{course}', [CourseController::class, 'update']);
        Route::patch('/courses/{course}/status', [CourseController::class, 'updateStatus']);
        Route::patch('/courses/{course}/publish', [CourseController::class, 'publish']);
        Route::patch('/courses/{course}/archive', [CourseController::class, 'archive']);
        Route::post('/courses/{course}/restore', [CourseController::class, 'restore'])->middleware('instructor.course');
        Route::post('/courses/{course}/duplicate', [CourseController::class, 'duplicate'])->middleware('instructor.course');
        Route::post('/courses/{course}/feature', [CourseController::class, 'feature'])->middleware('instructor.course');
        Route::delete('/courses/{course}', [CourseController::class, 'destroy'])->middleware('instructor.course');
        Route::post('/courses/bulk/publish', [CourseController::class, 'bulkPublish']);
        Route::post('/courses/bulk/archive', [CourseController::class, 'bulkArchive']);
        Route::post('/courses/bulk/restore', [CourseController::class, 'bulkRestore']);
        Route::post('/courses/bulk/delete', [CourseController::class, 'bulkDelete']);
        Route::post('/courses/bulk/feature', [CourseController::class, 'bulkFeature']);
        Route::prefix('courses/{course}')
            ->middleware('instructor.course')
            ->group(function () {
                Route::get('/sessions', [CourseSessionController::class, 'index']);
                Route::post('/sessions', [CourseSessionController::class, 'store']);
                Route::get('/sessions/{session}', [CourseSessionController::class, 'show']);
                Route::put('/sessions/{session}', [CourseSessionController::class, 'update']);
                Route::delete('/sessions/{session}', [CourseSessionController::class, 'destroy']);
                Route::post('/sessions/{session}/schedule', [CourseSessionController::class, 'schedule']);
                Route::post('/sessions/{session}/cancel', [CourseSessionController::class, 'cancel']);
                Route::post('/sessions/{session}/complete', [CourseSessionController::class, 'complete']);
                Route::get('/sessions/{session}/enrollments', [CourseSessionController::class, 'enrollments']);
                Route::get('/sessions/{session}/statistics', [CourseSessionController::class, 'statistics']);
                Route::get('/sessions/{session}/attendance', [SessionAttendanceController::class, 'index']);
                Route::get('/sessions/{session}/attendance/me', [SessionAttendanceController::class, 'me']);
                Route::post('/sessions/{session}/attendance/bulk', [SessionAttendanceController::class, 'bulkMark']);
                Route::post('/sessions/{session}/attendance/{tenantUserId}', [SessionAttendanceController::class, 'mark']);
                Route::get('/modules', [CourseModuleController::class, 'index']);
                Route::post('/modules', [CourseModuleController::class, 'store']);
                Route::get('/modules/export', [CourseModuleController::class, 'export']);
                Route::post('/modules/reorder', [CourseModuleController::class, 'reorder']);
                Route::get('/modules/{module}', [CourseModuleController::class, 'show']);
                Route::put('/modules/{module}', [CourseModuleController::class, 'update']);
                Route::patch('/modules/{module}/status', [CourseModuleController::class, 'updateStatus']);
                Route::patch('/modules/{module}/publish', [CourseModuleController::class, 'publish']);
                Route::patch('/modules/{module}/archive', [CourseModuleController::class, 'archive']);
                Route::post('/modules/{module}/feature', [CourseModuleController::class, 'toggleFeature']);
                Route::post('/modules/{module}/restore', [CourseModuleController::class, 'restore']);
                Route::post('/modules/{module}/duplicate', [CourseModuleController::class, 'duplicate']);
                Route::delete('/modules/{module}', [CourseModuleController::class, 'destroy']);

                Route::get('/sections', [CourseSectionController::class, 'index']);
                Route::post('/sections', [CourseSectionController::class, 'store']);
                Route::get('/sections/export', [CourseSectionController::class, 'export']);
                Route::post('/sections/reorder', [CourseSectionController::class, 'reorder']);
                Route::get('/sections/{section}', [CourseSectionController::class, 'show']);
                Route::put('/sections/{section}', [CourseSectionController::class, 'update']);
                Route::patch('/sections/{section}/status', [CourseSectionController::class, 'updateStatus']);
                Route::patch('/sections/{section}/publish', [CourseSectionController::class, 'publish']);
                Route::patch('/sections/{section}/unpublish', [CourseSectionController::class, 'unpublish']);
                Route::patch('/sections/{section}/archive', [CourseSectionController::class, 'archive']);
                Route::post('/sections/{section}/feature', [CourseSectionController::class, 'toggleFeature']);
                Route::post('/sections/{section}/restore', [CourseSectionController::class, 'restore']);
                Route::post('/sections/{section}/duplicate', [CourseSectionController::class, 'duplicate']);
                Route::post('/sections/{section}/move', [CourseSectionController::class, 'move']);
                Route::delete('/sections/{section}', [CourseSectionController::class, 'destroy']);

                Route::get('/sections/{section}/lessons', [CourseLessonController::class, 'index']);
                Route::get('/sections/{section}/lessons/export', [CourseLessonController::class, 'export']);
                Route::post('/sections/{section}/lessons', [CourseLessonController::class, 'store']);
                Route::post('/sections/{section}/lessons/reorder', [CourseLessonController::class, 'reorder']);
                Route::get('/sections/{section}/lessons/{lesson}', [CourseLessonController::class, 'show']);
                Route::put('/sections/{section}/lessons/{lesson}', [CourseLessonController::class, 'update']);
                Route::patch('/sections/{section}/lessons/{lesson}/status', [CourseLessonController::class, 'updateStatus']);
                Route::patch('/sections/{section}/lessons/{lesson}/publish', [CourseLessonController::class, 'publish']);
                Route::patch('/sections/{section}/lessons/{lesson}/archive', [CourseLessonController::class, 'archive']);
                Route::post('/sections/{section}/lessons/{lesson}/feature', [CourseLessonController::class, 'feature']);
                Route::post('/sections/{section}/lessons/{lesson}/move', [CourseLessonController::class, 'move']);
                Route::post('/sections/{section}/lessons/{lesson}/restore', [CourseLessonController::class, 'restore']);
                Route::post('/sections/{section}/lessons/{lesson}/duplicate', [CourseLessonController::class, 'duplicate']);
                Route::delete('/sections/{section}/lessons/{lesson}', [CourseLessonController::class, 'destroy']);

                Route::get('/sections/{section}/lessons/{lesson}/video', [LessonVideoController::class, 'show'])->middleware('billing.restriction:playback');
                Route::post('/sections/{section}/lessons/{lesson}/video', [LessonVideoController::class, 'store'])->middleware('billing.restriction:upload');
                Route::match(['put', 'patch'], '/sections/{section}/lessons/{lesson}/video', [LessonVideoController::class, 'update'])->middleware('billing.restriction:upload');
                Route::delete('/sections/{section}/lessons/{lesson}/video', [LessonVideoController::class, 'destroy']);
                Route::get('/sections/{section}/lessons/{lesson}/files', [LessonFileController::class, 'index']);
                Route::post('/sections/{section}/lessons/{lesson}/files', [LessonFileController::class, 'store']);
                Route::match(['put', 'patch'], '/sections/{section}/lessons/{lesson}/files/{file}', [LessonFileController::class, 'update']);
                Route::delete('/sections/{section}/lessons/{lesson}/files/{file}', [LessonFileController::class, 'destroy']);
                Route::get('/sections/{section}/lessons/{lesson}/text', [LessonTextController::class, 'show']);
                Route::post('/sections/{section}/lessons/{lesson}/text', [LessonTextController::class, 'store']);
                Route::match(['put', 'patch'], '/sections/{section}/lessons/{lesson}/text', [LessonTextController::class, 'update']);
                Route::delete('/sections/{section}/lessons/{lesson}/text', [LessonTextController::class, 'destroy']);

                Route::get('/sections/{section}/lessons/{lesson}/quiz', [LessonQuizController::class, 'show']);
                Route::post('/sections/{section}/lessons/{lesson}/quiz', [LessonQuizController::class, 'store']);
                Route::put('/sections/{section}/lessons/{lesson}/quiz', [LessonQuizController::class, 'update']);
                Route::patch('/sections/{section}/lessons/{lesson}/quiz/status', [LessonQuizController::class, 'updateStatus']);
                Route::delete('/sections/{section}/lessons/{lesson}/quiz', [LessonQuizController::class, 'destroy']);
                Route::get('/sections/{section}/lessons/{lesson}/assignment', [LessonAssignmentController::class, 'show']);
                Route::post('/sections/{section}/lessons/{lesson}/assignment', [LessonAssignmentController::class, 'store']);
                Route::put('/sections/{section}/lessons/{lesson}/assignment', [LessonAssignmentController::class, 'update']);
                Route::patch('/sections/{section}/lessons/{lesson}/assignment/status', [LessonAssignmentController::class, 'updateStatus']);
                Route::delete('/sections/{section}/lessons/{lesson}/assignment', [LessonAssignmentController::class, 'destroy']);
            });

        Route::post('/quizzes/{quiz}/questions', [QuizQuestionController::class, 'store']);
        Route::put('/quizzes/{quiz}/questions/{question}', [QuizQuestionController::class, 'update']);
        Route::delete('/quizzes/{quiz}/questions/{question}', [QuizQuestionController::class, 'destroy']);
        Route::put('/assignments/{assignment}/submissions/{submission}/grade', [AssignmentGradingController::class, 'grade']);
    });

    // Public routes
    Route::get('/health', function () {
        return response()->json(['status' => 'ok', 'version' => 'v1']);
    });
    Route::get('/health/live', [HealthController::class, 'liveness']);
    Route::get('/health/ready', [HealthController::class, 'readiness']);
    Route::post('/public/register', [PublicStudentRegisterController::class, 'register'])->middleware('throttle:10,1');
    Route::post('/public/email-verification/verify', [PublicEmailVerificationController::class, 'verify'])->middleware('throttle:20,1');
    Route::post('/public/email-verification/resend', [PublicEmailVerificationController::class, 'resend'])->middleware('throttle:5,1');
    Route::post('/public/auth/google', [PublicGoogleAuthController::class, 'authenticate'])->middleware('throttle:20,1');
    Route::post('/public/auth/google/complete', [PublicGoogleAuthController::class, 'complete'])->middleware('throttle:20,1');
    Route::get('/tenant/by-domain', [PublicTenantController::class, 'byDomain']);
    Route::get('/platform/domain-check', [PlatformDomainCheckController::class, 'check']);
    Route::get('/public/news', [PublicNewsController::class, 'index']);
    Route::get('/public/services', [TenantServiceController::class, 'publicIndex']);
    Route::get('/public/services/{service}', [TenantServiceController::class, 'publicShow']);
    Route::get('/public/projects', [TenantProjectController::class, 'publicIndex']);
    Route::get('/public/projects/{slug}', [TenantProjectController::class, 'publicShow']);
    Route::post('/public/translate', PublicTranslationController::class)->middleware('throttle:180,1');
    Route::get('/public/blog', [BlogController::class, 'publicIndex']);
    Route::get('/public/blog/{slug}', [BlogController::class, 'publicShow']);
    Route::get('/public/payment-gateways', [PaymentGatewayController::class, 'available']);
    Route::get('/public/seo/articles', [PublicSeoContentController::class, 'index'])->defaults('type', 'article');
    Route::get('/public/seo/guides', [PublicSeoContentController::class, 'index'])->defaults('type', 'guide');
    Route::get('/public/seo/articles/{slug}', [PublicSeoContentController::class, 'show'])->defaults('type', 'article');
    Route::get('/public/seo/guides/{slug}', [PublicSeoContentController::class, 'show'])->defaults('type', 'guide');
    Route::get('/public/seo/faq-collections/{slug}', [PublicSeoContentController::class, 'show'])->defaults('type', 'faq_collection');
    Route::get('/public/hero', [PublicHeroController::class, 'index']);
    Route::get('/public/why-choose-us', [PublicWhyChooseUsController::class, 'index']);
    Route::get('/public/community-section', [PublicCommunitySectionController::class, 'index']);
    Route::get('/public/courses-page', [PublicCoursesPageController::class, 'index']);
    Route::get('/public/about', [PublicAboutController::class, 'index']);
    Route::get('/public/legal', [PublicLegalController::class, 'index']);
    Route::get('/public/footer', [PublicFooterController::class, 'index']);
    Route::get('/public/about', [PublicAboutController::class, 'index']);
    Route::get('/public/educational-stages', [PublicEducationalStageController::class, 'index']);
    Route::get('/public/educational-stages/stats', [PublicEducationalStageController::class, 'stats']);
    Route::get('/certificates/verify/{code}', [CertificateVerificationController::class, 'show']);
    Route::post('/integrations/bunny/webhooks', BunnyWebhookController::class);
    Route::get('/webhooks/whatsapp/{tenant}', [WhatsAppWebhookController::class, 'verify']);
    Route::post('/webhooks/whatsapp/{tenant}', [WhatsAppWebhookController::class, 'handle']);
    Route::post('/payments/fawaterk/webhook_json', [FawaterkWebhookController::class, 'handle'])
        ->middleware('throttle:60,1')
        ->name('payments.fawaterk.webhook');
    Route::post('/payments/paymob/webhook', [PaymobWebhookController::class, 'handle'])
        ->middleware('throttle:120,1')
        ->name('payments.paymob.webhook');
    Route::post('/payments/billing-paymob/webhook', [\App\Http\Controllers\Api\v1\BillingGatewayController::class, 'webhook'])
        ->middleware('throttle:120,1')
        ->name('payments.billing-paymob.webhook');
    Route::get('/payments/paymob/return', [PaymobWebhookController::class, 'redirect'])
        ->middleware('throttle:60,1')
        ->name('payments.paymob.return');
    Route::get('/payments/paypal/return', [PayPalReturnController::class, 'complete'])
        ->middleware('throttle:30,1')
        ->name('payments.paypal.return');
    Route::get('/payments/paypal/cancel', [PayPalReturnController::class, 'cancel'])
        ->middleware('throttle:30,1')
        ->name('payments.paypal.cancel');
    Route::get('/media/serve/{path}', [MediaProxyController::class, 'serve'])
        ->where('path', '.*')
        ->middleware('throttle:1200,1')
        ->name('media.serve');

    // Public course routes (no auth required)
    Route::get('/public/instructors', [PublicInstructorController::class, 'index']);
    Route::get('/public/instructors/{instructor}', [PublicInstructorController::class, 'show'])
        ->whereNumber('instructor');
    Route::get('/public/courses', [PublicCourseController::class, 'index']);
    Route::get('/public/courses/{slug}', [PublicCourseController::class, 'show']);
    Route::get('/public/courses/{slug}/modules', [PublicCourseController::class, 'modules']);
    Route::get('/public/courses/{slug}/related', [PublicCourseController::class, 'related']);
    Route::get('/public/courses/{slug}/lessons/{lesson}/video', [PublicCourseLessonVideoController::class, 'show'])->middleware('billing.restriction:playback');
    Route::get('/public/courses/{slug}/lessons/{lesson}/files', [PublicCourseLessonFileController::class, 'show']);

    // Enrollment check (requires auth)
    Route::middleware(['auth:sanctum', 'tenant.membership'])->group(function () {
        Route::get('/projects', [TenantProjectController::class, 'index'])->middleware('permission:tenant.manage');
        Route::post('/projects/upload-image', [TenantProjectController::class, 'uploadImage'])->middleware(['permission:tenant.manage', 'throttle:30,1']);
        Route::post('/projects', [TenantProjectController::class, 'store'])->middleware('permission:tenant.manage');
        Route::put('/projects/{project}', [TenantProjectController::class, 'update'])->whereNumber('project')->middleware('permission:tenant.manage');
        Route::delete('/projects/{project}', [TenantProjectController::class, 'destroy'])->whereNumber('project')->middleware('permission:tenant.manage');
        Route::get('/services', [TenantServiceController::class, 'index'])->middleware('any-permission:tenant.manage,services.view');
        Route::get('/services/instructors', [TenantServiceController::class, 'instructors'])->middleware('any-permission:tenant.manage,services.view');
        Route::post('/services/upload-image', [TenantServiceController::class, 'uploadImage'])->middleware(['any-permission:tenant.manage,services.create,services.update', 'throttle:30,1']);
        Route::post('/services', [TenantServiceController::class, 'store'])->middleware('any-permission:tenant.manage,services.create');
        Route::put('/services/{service}', [TenantServiceController::class, 'update'])->whereNumber('service')->middleware('any-permission:tenant.manage,services.update');
        Route::delete('/services/{service}', [TenantServiceController::class, 'destroy'])->whereNumber('service')->middleware('any-permission:tenant.manage,services.delete');
        Route::get('/public/courses/{slug}/enrollment', [PublicEnrollmentCheckController::class, 'show']);
        Route::get('/public/courses/{slug}/direct-payment/quote', [DirectCoursePaymentController::class, 'quote'])
            ->middleware('throttle:60,1');
        Route::post('/public/courses/{slug}/enroll', [PublicCoursePurchaseController::class, 'store'])->middleware('throttle:10,1');
        Route::post('/public/courses/{slug}/direct-payment', [DirectCoursePaymentController::class, 'create'])->middleware('throttle:10,1');
        Route::get('/public/course-payments/{reference}', [DirectCoursePaymentController::class, 'status'])->middleware('throttle:60,1');
    });

    Route::prefix('auth')->group(function () {
        Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:tenant-login');
        Route::post('/refresh', [AuthController::class, 'refresh'])->middleware('throttle:tenant-refresh');
        Route::post('/forgot-password', [PasswordResetController::class, 'forgotPassword'])->middleware('throttle:5,1');
        Route::post('/reset-password', [PasswordResetController::class, 'resetPassword'])->middleware('throttle:5,1');
        Route::post('/invitations/accept', [InvitationController::class, 'accept'])->middleware('throttle:10,1');

        Route::middleware(['auth:sanctum', 'tenant.membership'])->group(function () {
            Route::post('/logout', [AuthController::class, 'logout']);
            Route::get('/me', CurrentUserController::class);
            Route::post('/invitations', [InvitationController::class, 'store'])->middleware('throttle:10,1');
        });
    });

    // Authenticated routes
    Route::middleware(['auth:sanctum', 'tenant.membership'])->group(function () {
        Route::get('/teacher/billing/wallet', [\App\Http\Controllers\Api\v1\TenantBillingWalletController::class, 'show']);
        Route::get('/teacher/billing/usage', [\App\Http\Controllers\Api\v1\TenantBillingUsageController::class, 'index']);
        Route::get('/teacher/billing/usage/videos', [\App\Http\Controllers\Api\v1\TenantBillingUsageController::class, 'videos']);
        Route::get('/teacher/billing/usage/videos/{guid}', [\App\Http\Controllers\Api\v1\TenantBillingUsageController::class, 'video'])->where('guid', '[A-Za-z0-9_-]+');
        Route::get('/teacher/billing/statements/{period}', [\App\Http\Controllers\Api\v1\TenantBillingUsageController::class, 'statement'])->where('period', '\\d{4}-(0[1-9]|1[0-2])');
        Route::get('/teacher/billing/topups', [\App\Http\Controllers\Api\v1\TenantBillingTopupController::class, 'index']);
        Route::post('/teacher/billing/topups/gateway', [\App\Http\Controllers\Api\v1\BillingGatewayController::class, 'checkout'])->middleware('throttle:10,1');
        Route::post('/teacher/billing/topups/manual', [\App\Http\Controllers\Api\v1\TenantBillingTopupController::class, 'submit'])->middleware('throttle:5,1');
        Route::post('/teacher/billing/topups/vouchers/redeem', [\App\Http\Controllers\Api\v1\TenantBillingTopupController::class, 'redeem'])->middleware('throttle:10,1');
        Route::post('/teacher/billing/topups/{topup}/cancel', [\App\Http\Controllers\Api\v1\TenantBillingTopupController::class, 'cancel'])->whereNumber('topup');
        Route::get('/teacher/billing/topups/receipts/{receipt}', [\App\Http\Controllers\Api\v1\TenantBillingTopupController::class, 'receipt'])->whereNumber('receipt')->middleware('signed')->name('billing.receipt');
        Route::get('/teacher/billing/topups/invoices/{invoice}', [\App\Http\Controllers\Api\v1\TenantBillingTopupController::class, 'invoice'])->whereNumber('invoice');
        Route::get('/teacher/billing/bunny', [\App\Http\Controllers\Api\v1\TenantBunnyWalletController::class, 'show']);
        Route::post('/teacher/billing/bunny/redeem', [\App\Http\Controllers\Api\v1\TenantBunnyWalletController::class, 'redeemVoucher'])->middleware('throttle:10,1');
        Route::post('/teacher/billing/bunny/manual-topup', [\App\Http\Controllers\Api\v1\TenantBunnyWalletController::class, 'submitManualTopup'])->middleware('throttle:5,1');

        Route::post('/blog/manage/upload-image', [BlogController::class, 'uploadImage'])->middleware('throttle:30,1');
        Route::get('/blog/manage', [BlogController::class, 'manageIndex']);
        Route::post('/blog/manage', [BlogController::class, 'store']);
        Route::get('/blog/manage/{post}', [BlogController::class, 'manageShow'])->whereNumber('post');
        Route::put('/blog/manage/{post}', [BlogController::class, 'update'])->whereNumber('post');
        Route::delete('/blog/manage/{post}', [BlogController::class, 'destroy'])->whereNumber('post');
        Route::get('/instructors/options', [InstructorController::class, 'options']);
        Route::get('/instructors', [InstructorController::class, 'index']);
        Route::post('/instructors', [InstructorController::class, 'store'])->middleware('throttle:10,1');
        Route::delete('/instructors/{instructor}', [InstructorController::class, 'destroy']);
        Route::patch('/instructors/{instructor}/status', [InstructorController::class, 'updateStatus']);
        Route::post('/instructors/{instructor}/reset-password', [InstructorController::class, 'resetPassword'])->middleware('throttle:10,1');

        Route::get('/user', function (Request $request) {
            return $request->user();
        });

        // Student wallet (self-service)
        Route::get('/student/wallet', [WalletController::class, 'me']);
        Route::get('/student/wallet/transactions', [WalletController::class, 'transactions']);
        Route::post('/student/wallet/recharge', [WalletController::class, 'recharge'])->middleware('throttle:20,1');
        Route::post('/student/wallet/online-recharge', [WalletController::class, 'createOnlinePayment'])->middleware('throttle:20,1');
        Route::get('/student/wallet/payments/{reference}', [WalletController::class, 'onlinePaymentStatus']);

        // Student self-service dashboard & profile
        Route::get('/student/dashboard', [StudentDashboardController::class, 'show']);
        Route::get('/student/courses', [StudentCourseController::class, 'index']);
        Route::get('/student/profile', [StudentProfileController::class, 'profile']);
        Route::put('/student/profile', [StudentProfileController::class, 'updateProfile']);
        Route::post('/student/profile/avatar', [StudentProfileController::class, 'updateAvatar']);
        Route::get('/student/settings', [StudentSettingsController::class, 'show']);
        Route::put('/student/settings', [StudentSettingsController::class, 'update']);

        // Teacher payment gateway settings
        Route::get('/teacher/payment-history', [TeacherPaymentHistoryController::class, 'index'])
            ->middleware('permission:payment-gateway.manage');
        Route::get('/teacher/payment-gateway', [PaymentGatewayController::class, 'show']);
        Route::put('/teacher/payment-gateway', [PaymentGatewayController::class, 'update']);
        Route::get('/teacher/payment-gateway/fawaterk/methods', [PaymentGatewayController::class, 'fawaterkMethods']);

        Route::get('/courses/metrics', [CourseController::class, 'metrics']);
        Route::get('/courses/export', [CourseController::class, 'export']);
        Route::post('/courses/bulk/publish', [CourseController::class, 'bulkPublish']);
        Route::post('/courses/bulk/archive', [CourseController::class, 'bulkArchive']);
        Route::post('/courses/bulk/restore', [CourseController::class, 'bulkRestore']);
        Route::post('/courses/bulk/delete', [CourseController::class, 'bulkDelete']);
        Route::post('/courses/bulk/feature', [CourseController::class, 'bulkFeature']);
        Route::patch('/courses/{course}/status', [CourseController::class, 'updateStatus']);
        Route::patch('/courses/{course}/publish', [CourseController::class, 'publish']);
        Route::patch('/courses/{course}/archive', [CourseController::class, 'archive']);
        Route::post('/courses/{course}/restore', [CourseController::class, 'restore']);
        Route::post('/courses/{course}/duplicate', [CourseController::class, 'duplicate']);
        Route::post('/courses/{course}/feature', [CourseController::class, 'feature']);
        Route::apiResource('courses', CourseController::class);
        Route::put('/courses/{course}/instructor', [CourseController::class, 'assignInstructor']);
        Route::get('/courses/{course}/sessions', [CourseSessionController::class, 'index']);
        Route::post('/courses/{course}/sessions', [CourseSessionController::class, 'store']);
        Route::get('/courses/{course}/sessions/{session}', [CourseSessionController::class, 'show']);
        Route::put('/courses/{course}/sessions/{session}', [CourseSessionController::class, 'update']);
        Route::delete('/courses/{course}/sessions/{session}', [CourseSessionController::class, 'destroy']);
        Route::post('/courses/{course}/sessions/{session}/schedule', [CourseSessionController::class, 'schedule']);
        Route::post('/courses/{course}/sessions/{session}/cancel', [CourseSessionController::class, 'cancel']);
        Route::post('/courses/{course}/sessions/{session}/complete', [CourseSessionController::class, 'complete']);
        Route::get('/courses/{course}/sessions/{session}/enrollments', [CourseSessionController::class, 'enrollments']);
        Route::get('/courses/{course}/sessions/{session}/statistics', [CourseSessionController::class, 'statistics']);
        Route::get('/courses/{course}/sessions/{session}/attendance', [SessionAttendanceController::class, 'index']);
        Route::get('/courses/{course}/sessions/{session}/attendance/me', [SessionAttendanceController::class, 'me']);
        Route::post('/courses/{course}/sessions/{session}/attendance/bulk', [SessionAttendanceController::class, 'bulkMark']);
        Route::post('/courses/{course}/sessions/{session}/attendance/{tenantUserId}', [SessionAttendanceController::class, 'mark']);
        Route::get('/analytics/overview', [TenantAnalyticsController::class, 'overview']);
        Route::get('/analytics/courses', [TenantAnalyticsController::class, 'courses']);
        Route::get('/analytics/learners', [TenantAnalyticsController::class, 'learners']);
        Route::get('/dashboard/stats', [TeacherDashboardController::class, 'stats']);
        Route::get('/courses/{course}/analytics', [CourseAnalyticsController::class, 'show']);
        Route::get('/learners/{membership}/analytics', [LearnerAnalyticsController::class, 'show']);
        Route::get('/notifications', [NotificationController::class, 'index']);
        Route::get('/notifications/unread', [NotificationController::class, 'unread']);
        Route::patch('/notifications/{notification}/read', [NotificationController::class, 'read']);
        Route::patch('/notifications/{notification}/archive', [NotificationController::class, 'archive']);
        Route::get('/notification-preferences', [NotificationPreferenceController::class, 'index']);
        Route::put('/notification-preferences', [NotificationPreferenceController::class, 'update']);
        Route::get('/tenant/whatsapp-integration', [TenantWhatsAppIntegrationController::class, 'show']);
        Route::put('/tenant/whatsapp-integration', [TenantWhatsAppIntegrationController::class, 'update']);
        Route::post('/tenant/whatsapp-integration/test', [TenantWhatsAppIntegrationController::class, 'test']);
        Route::get('/tenant/mail-settings', [TenantMailSettingsController::class, 'show']);
        Route::put('/tenant/mail-settings', [TenantMailSettingsController::class, 'update']);
        Route::post('/tenant/mail-settings/test', [TenantMailSettingsController::class, 'test']);
        Route::get('/tenant/google-auth-settings', [TenantGoogleAuthSettingsController::class, 'show']);
        Route::put('/tenant/google-auth-settings', [TenantGoogleAuthSettingsController::class, 'update']);
        Route::get('/notification-templates', [NotificationTemplateController::class, 'index']);
        Route::post('/notification-templates', [NotificationTemplateController::class, 'store']);
        Route::put('/notification-templates/{template}', [NotificationTemplateController::class, 'update']);
        Route::delete('/notification-templates/{template}', [NotificationTemplateController::class, 'destroy']);
        Route::get('/certificates/templates', [CertificateTemplateController::class, 'index']);
        Route::post('/certificates/templates', [CertificateTemplateController::class, 'store']);
        Route::put('/certificates/templates/{template}', [CertificateTemplateController::class, 'update']);
        Route::patch('/certificates/templates/{template}/status', [CertificateTemplateController::class, 'updateStatus']);
        Route::delete('/certificates/templates/{template}', [CertificateTemplateController::class, 'destroy']);
        Route::get('/certificates', [CertificateController::class, 'index']);
        Route::get('/certificates/me', [CertificateController::class, 'me']);
        Route::get('/certificates/applications', [CertificateApplicationController::class, 'index']);
        Route::get('/certificates/applications/me', [CertificateApplicationController::class, 'myApplications']);
        Route::post('/certificates/applications', [CertificateApplicationController::class, 'apply']);
        Route::post('/certificates/applications/{application}/approve', [CertificateApplicationController::class, 'approve']);
        Route::post('/certificates/applications/{application}/reject', [CertificateApplicationController::class, 'reject']);
        Route::post('/certificates/applications/{application}/issue', [CertificateApplicationController::class, 'issue']);
        Route::get('/enrollments/{enrollment}/certificate-eligibility', [CertificateApplicationController::class, 'eligibility']);
        Route::get('/courses/{course}/certificate-rule', [CourseCertificateRuleController::class, 'show']);
        Route::put('/courses/{course}/certificate-rule', [CourseCertificateRuleController::class, 'update']);
        Route::get('/certificates/{certificate}', [CertificateController::class, 'show']);
        Route::post('/certificates/{certificate}/revoke', [CertificateController::class, 'revoke']);
        Route::get('/courses/{course}/access', [CourseAccessController::class, 'show']);
        Route::put('/courses/{course}/access', [CourseAccessController::class, 'update']);
        Route::get('/courses/{course}/can-access', [CourseAccessController::class, 'canAccess']);
        Route::get('/lessons/{lesson}/access', [LessonAccessController::class, 'show']);
        Route::put('/lessons/{lesson}/access', [LessonAccessController::class, 'update']);
        Route::get('/lessons/{lesson}/can-access', [LessonAccessController::class, 'canAccess']);
        Route::get('/lessons/{lesson}/exam-entry', [ExamEntryController::class, 'show']);
        Route::post('/lessons/{lesson}/exam-sessions/start', [ExamSessionController::class, 'start'])->middleware('throttle:10,1');
        Route::get('/lessons/{lesson}/exam-sessions/current', [ExamSessionController::class, 'current']);
        Route::get('/exams/active-attempt', [ExamSessionController::class, 'activeAttempt']);
        Route::get('/exam-sessions/{attempt}', [ExamSessionController::class, 'show']);
        Route::put('/exam-sessions/{attempt}/answers/{examQuestion}', [ExamSessionController::class, 'saveAnswer'])->middleware('throttle:300,1');
        Route::post('/exam-sessions/{attempt}/answers/{examQuestion}/upload-intent', [ExamAnswerPageUploadController::class, 'uploadIntent'])->middleware('throttle:20,1');
        Route::put('/exam-sessions/{attempt}/answers/{examQuestion}/pages/{session}/upload', [ExamAnswerPageUploadController::class, 'upload'])->name('exam-bank.answer-pages.upload')->middleware('throttle:300,1');
        Route::post('/exam-sessions/{attempt}/answers/{examQuestion}/pages/{session}/confirm', [ExamAnswerPageUploadController::class, 'confirm'])->middleware('throttle:300,1');
        Route::put('/exam-sessions/{attempt}/progress', [ExamSessionController::class, 'saveProgress'])->middleware('throttle:300,1');
        Route::post('/exam-sessions/{attempt}/submit', [ExamSessionController::class, 'submit'])->middleware('throttle:10,1');
        Route::get('/exam-attempts/{attempt}/result', [ExamResultController::class, 'show']);
        Route::get('/exam-attempts/{attempt}/answers/{examQuestion}/pages', [ExamAnswerPageReadController::class, 'index'])->name('exam-bank.answer-pages.index');
        Route::get('/exam-attempts/{attempt}/answers/{examQuestion}/pages/{page}', [ExamAnswerPageReadController::class, 'show'])->name('exam-bank.answer-pages.show');
        Route::put('/exam-attempts/{attempt}/answers/{examQuestion}/pages/reorder', [ExamAnswerPageManageController::class, 'reorder'])->middleware('throttle:60,1');
        Route::delete('/exam-attempts/{attempt}/answers/{examQuestion}/pages/{page}', [ExamAnswerPageManageController::class, 'destroy'])->middleware('throttle:60,1');
        Route::put('/exam-attempts/{attempt}/answers/{answer}/grade', [ExamManualGradingController::class, 'grade'])->middleware('throttle:60,1');
        Route::get('/exams/{exam}/grading-queue', [ExamManualGradingController::class, 'pendingQueue']);
        Route::get('/exams/{exam}/attempts', [ExamResultController::class, 'history']);
        Route::post('/exam-attempts/{attempt}/practice', [ExamResultController::class, 'practice'])->middleware('throttle:10,1');
        Route::get('/enrollments', [EnrollmentController::class, 'index']);
        Route::post('/courses/{course}/enrollments', [EnrollmentController::class, 'store']);
        Route::get('/enrollments/{enrollment}', [EnrollmentController::class, 'show']);
        Route::patch('/enrollments/{enrollment}/status', [EnrollmentController::class, 'updateStatus']);
        Route::get('/enrollments/{enrollment}/progress', [ProgressController::class, 'index']);
        Route::get('/enrollments/{enrollment}/completion', [CompletionController::class, 'show']);
        Route::post('/lessons/{lesson}/progress/start', [ProgressController::class, 'start']);
        Route::post('/lessons/{lesson}/progress/update', [ProgressController::class, 'update']);
        Route::post('/lessons/{lesson}/progress/complete', [ProgressController::class, 'complete']);
        Route::get('/lessons/{lesson}/notes', [LessonNoteController::class, 'index']);
        Route::post('/lessons/{lesson}/notes', [LessonNoteController::class, 'store']);
        Route::put('/lessons/{lesson}/notes/{note}', [LessonNoteController::class, 'update']);
        Route::delete('/lessons/{lesson}/notes/{note}', [LessonNoteController::class, 'destroy']);
        Route::get('/lessons/{lesson}/bookmarks', [LessonBookmarkController::class, 'index']);
        Route::post('/lessons/{lesson}/bookmarks', [LessonBookmarkController::class, 'store']);
        Route::put('/lessons/{lesson}/bookmarks/{bookmark}', [LessonBookmarkController::class, 'update']);
        Route::delete('/lessons/{lesson}/bookmarks/{bookmark}', [LessonBookmarkController::class, 'destroy']);
        Route::post('/courses/{course}/instructors', [CourseInstructorController::class, 'store']);
        Route::delete('/courses/{course}/instructors/{instructor}', [CourseInstructorController::class, 'destroy']);
        Route::get('/courses/{course}/settings', [CourseSettingController::class, 'index']);
        Route::put('/courses/{course}/settings/{group}', [CourseSettingController::class, 'update']);
        Route::post('/media/upload-intents', [MediaUploadController::class, 'store'])->middleware('billing.restriction:upload');
        Route::post('/media/upload-intents/{session}/confirm', [MediaUploadController::class, 'confirm'])->middleware('billing.restriction:upload');
        Route::get('/media/assets/{asset}/status', [MediaUploadController::class, 'status']);
        Route::delete('/media/assets/{asset}', [MediaUploadController::class, 'destroy']);
        Route::post('/media/videos/upload-intents', [VideoUploadController::class, 'store'])->middleware('billing.restriction:upload');
        Route::post('/media/videos/upload-intents/{session}/confirm', [VideoUploadController::class, 'confirm'])->middleware('billing.restriction:upload');
        Route::get('/media/videos/{asset}/status', [VideoStatusController::class, 'show']);
        Route::post('/videos/{asset}/play', [VideoPlaybackController::class, 'play'])->middleware('billing.restriction:playback');
        Route::post('/videos/playback/{session}/progress', [VideoPlaybackController::class, 'progress']);
        Route::post('/videos/playback/{session}/close', [VideoPlaybackController::class, 'close']);

        // Media Library routes
        Route::prefix('media-library')->group(function () {
            Route::get('/assets', [MediaLibraryController::class, 'index']);
            Route::get('/assets/{id}', [MediaLibraryController::class, 'show']);
            Route::put('/assets/{id}', [MediaLibraryController::class, 'update']);
            Route::delete('/assets/{id}', [MediaLibraryController::class, 'destroy']);
            Route::post('/assets/{id}/restore', [MediaLibraryController::class, 'restore']);
            Route::post('/assets/{id}/duplicate', [MediaLibraryController::class, 'duplicate']);
            Route::put('/assets/{id}/rename', [MediaLibraryController::class, 'rename']);
            Route::put('/assets/{id}/move', [MediaLibraryController::class, 'move']);
            Route::post('/assets/{id}/favorite', [MediaLibraryController::class, 'favorite']);
            Route::post('/assets/{id}/pin', [MediaLibraryController::class, 'pin']);
            Route::post('/assets/{id}/archive', [MediaLibraryController::class, 'archiveAsset']);
            Route::post('/assets/bulk/delete', [MediaLibraryController::class, 'bulkDelete']);
            Route::post('/assets/bulk/restore', [MediaLibraryController::class, 'bulkRestore']);
            Route::post('/assets/bulk/move', [MediaLibraryController::class, 'bulkMove']);
            Route::post('/assets/bulk/tag', [MediaLibraryController::class, 'bulkTag']);

            Route::get('/folders/tree', [MediaLibraryFolderController::class, 'tree']);
            Route::get('/folders', [MediaLibraryFolderController::class, 'index']);
            Route::post('/folders', [MediaLibraryFolderController::class, 'store']);
            Route::get('/folders/{id}', [MediaLibraryFolderController::class, 'show']);
            Route::put('/folders/{id}', [MediaLibraryFolderController::class, 'update']);
            Route::put('/folders/{id}/move', [MediaLibraryFolderController::class, 'move']);
            Route::delete('/folders/{id}', [MediaLibraryFolderController::class, 'destroy']);
            Route::get('/folders/{id}/breadcrumbs', [MediaLibraryFolderController::class, 'breadcrumbs']);

            Route::get('/metrics', [MediaLibraryMetricsController::class, 'index']);
            Route::get('/storage', [MediaLibraryMetricsController::class, 'storage']);
            Route::get('/recent', [MediaLibraryMetricsController::class, 'recent']);

            Route::get('/upload/balance', [MediaLibraryUploadController::class, 'uploadBalance']);
            Route::post('/upload/intent', [MediaLibraryUploadController::class, 'uploadIntent'])->middleware('billing.restriction:upload');
            Route::post('/upload/file', [MediaLibraryUploadController::class, 'uploadFile'])->middleware('billing.restriction:upload');
            Route::put('/upload/local/{session}', [MediaLibraryUploadController::class, 'uploadLocalBytes'])->middleware('billing.restriction:upload');
            Route::post('/upload/{session}/confirm', [MediaLibraryUploadController::class, 'confirmUpload'])->middleware('billing.restriction:upload');
            Route::get('/assets/{asset}/status', [MediaLibraryUploadController::class, 'status']);
            Route::get('/assets/{asset}/signed-url', [MediaLibraryUploadController::class, 'signedUrl'])->middleware('billing.restriction:playback');

            // Resumable multipart upload pipeline (backend transport).
            Route::post('/upload/resumable/intent', [MediaLibraryUploadController::class, 'resumableIntent'])->middleware('billing.restriction:upload');
            Route::put('/upload/resumable/{session}/chunk', [MediaLibraryUploadController::class, 'resumableChunk'])
                ->withoutMiddleware('throttle:api')
                ->middleware(['throttle:resumable-upload', 'billing.restriction:upload']);
            Route::get('/upload/resumable/{session}/resume', [MediaLibraryUploadController::class, 'resumableResume'])->middleware('billing.restriction:upload');
            Route::post('/upload/resumable/{session}/finalize', [MediaLibraryUploadController::class, 'resumableFinalize'])->middleware('billing.restriction:upload');
            Route::post('/upload/{session}/cancel', [MediaLibraryUploadController::class, 'cancelSession']);
        });

        Route::get('/modules/metrics', [CourseModuleController::class, 'metrics']);
        Route::get('/courses/{course}/modules', [CourseModuleController::class, 'index']);
        Route::post('/courses/{course}/modules', [CourseModuleController::class, 'store']);
        Route::get('/courses/{course}/modules/export', [CourseModuleController::class, 'export']);
        Route::post('/courses/{course}/modules/reorder', [CourseModuleController::class, 'reorder']);
        Route::get('/courses/{course}/modules/{module}', [CourseModuleController::class, 'show']);
        Route::put('/courses/{course}/modules/{module}', [CourseModuleController::class, 'update']);
        Route::patch('/courses/{course}/modules/{module}/status', [CourseModuleController::class, 'updateStatus']);
        Route::patch('/courses/{course}/modules/{module}/publish', [CourseModuleController::class, 'publish']);
        Route::patch('/courses/{course}/modules/{module}/archive', [CourseModuleController::class, 'archive']);
        Route::post('/courses/{course}/modules/{module}/feature', [CourseModuleController::class, 'toggleFeature']);
        Route::post('/courses/{course}/modules/{module}/restore', [CourseModuleController::class, 'restore']);
        Route::post('/courses/{course}/modules/{module}/duplicate', [CourseModuleController::class, 'duplicate']);
        Route::delete('/courses/{course}/modules/{module}', [CourseModuleController::class, 'destroy']);

        Route::get('/sections/metrics', [CourseSectionController::class, 'metrics']);
        Route::get('/courses/{course}/sections', [CourseSectionController::class, 'index']);
        Route::post('/courses/{course}/sections', [CourseSectionController::class, 'store']);
        Route::get('/courses/{course}/sections/export', [CourseSectionController::class, 'export']);
        Route::post('/courses/{course}/sections/reorder', [CourseSectionController::class, 'reorder']);
        Route::get('/courses/{course}/sections/{section}', [CourseSectionController::class, 'show']);
        Route::put('/courses/{course}/sections/{section}', [CourseSectionController::class, 'update']);
        Route::patch('/courses/{course}/sections/{section}/status', [CourseSectionController::class, 'updateStatus']);
        Route::patch('/courses/{course}/sections/{section}/publish', [CourseSectionController::class, 'publish']);
        Route::patch('/courses/{course}/sections/{section}/unpublish', [CourseSectionController::class, 'unpublish']);
        Route::patch('/courses/{course}/sections/{section}/archive', [CourseSectionController::class, 'archive']);
        Route::post('/courses/{course}/sections/{section}/lock', [CourseSectionController::class, 'toggleLock']);
        Route::post('/courses/{course}/sections/{section}/feature', [CourseSectionController::class, 'toggleFeature']);
        Route::post('/courses/{course}/sections/{section}/restore', [CourseSectionController::class, 'restore']);
        Route::post('/courses/{course}/sections/{section}/duplicate', [CourseSectionController::class, 'duplicate']);
        Route::post('/courses/{course}/sections/{section}/move', [CourseSectionController::class, 'move']);
        Route::delete('/courses/{course}/sections/{section}', [CourseSectionController::class, 'destroy']);
        Route::get('/lessons/metrics', [CourseLessonController::class, 'metrics']);
        Route::get('/courses/{course}/sections/{section}/lessons', [CourseLessonController::class, 'index']);
        Route::get('/courses/{course}/sections/{section}/lessons/export', [CourseLessonController::class, 'export']);
        Route::post('/courses/{course}/sections/{section}/lessons', [CourseLessonController::class, 'store']);
        Route::post('/courses/{course}/sections/{section}/lessons/reorder', [CourseLessonController::class, 'reorder']);
        Route::get('/courses/{course}/sections/{section}/lessons/{lesson}', [CourseLessonController::class, 'show']);
        Route::put('/courses/{course}/sections/{section}/lessons/{lesson}', [CourseLessonController::class, 'update']);
        Route::patch('/courses/{course}/sections/{section}/lessons/{lesson}/status', [CourseLessonController::class, 'updateStatus']);
        Route::patch('/courses/{course}/sections/{section}/lessons/{lesson}/publish', [CourseLessonController::class, 'publish']);
        Route::patch('/courses/{course}/sections/{section}/lessons/{lesson}/archive', [CourseLessonController::class, 'archive']);
        Route::post('/courses/{course}/sections/{section}/lessons/{lesson}/feature', [CourseLessonController::class, 'feature']);
        Route::post('/courses/{course}/sections/{section}/lessons/{lesson}/free-preview', [CourseLessonController::class, 'freePreview']);
        Route::post('/courses/{course}/sections/{section}/lessons/{lesson}/move', [CourseLessonController::class, 'move']);
        Route::post('/courses/{course}/sections/{section}/lessons/{lesson}/restore', [CourseLessonController::class, 'restore']);
        Route::post('/courses/{course}/sections/{section}/lessons/{lesson}/duplicate', [CourseLessonController::class, 'duplicate']);
        Route::delete('/courses/{course}/sections/{section}/lessons/{lesson}', [CourseLessonController::class, 'destroy']);
        Route::get('/courses/{course}/sections/{section}/lessons/{lesson}/video', [LessonVideoController::class, 'show'])->middleware('billing.restriction:playback');
        Route::post('/courses/{course}/sections/{section}/lessons/{lesson}/video', [LessonVideoController::class, 'store'])->middleware('billing.restriction:upload');
        Route::match(['put', 'patch'], '/courses/{course}/sections/{section}/lessons/{lesson}/video', [LessonVideoController::class, 'update'])->middleware('billing.restriction:upload');
        Route::delete('/courses/{course}/sections/{section}/lessons/{lesson}/video', [LessonVideoController::class, 'destroy']);
        Route::get('/courses/{course}/sections/{section}/lessons/{lesson}/files', [LessonFileController::class, 'index']);
        Route::post('/courses/{course}/sections/{section}/lessons/{lesson}/files', [LessonFileController::class, 'store']);
        Route::match(['put', 'patch'], '/courses/{course}/sections/{section}/lessons/{lesson}/files/{file}', [LessonFileController::class, 'update']);
        Route::delete('/courses/{course}/sections/{section}/lessons/{lesson}/files/{file}', [LessonFileController::class, 'destroy']);
        Route::get('/courses/{course}/sections/{section}/lessons/{lesson}/text', [LessonTextController::class, 'show']);
        Route::post('/courses/{course}/sections/{section}/lessons/{lesson}/text', [LessonTextController::class, 'store']);
        Route::match(['put', 'patch'], '/courses/{course}/sections/{section}/lessons/{lesson}/text', [LessonTextController::class, 'update']);
        Route::delete('/courses/{course}/sections/{section}/lessons/{lesson}/text', [LessonTextController::class, 'destroy']);
        Route::get('/courses/{course}/sections/{section}/lessons/{lesson}/quiz', [LessonQuizController::class, 'show']);
        Route::post('/courses/{course}/sections/{section}/lessons/{lesson}/quiz', [LessonQuizController::class, 'store']);
        Route::put('/courses/{course}/sections/{section}/lessons/{lesson}/quiz', [LessonQuizController::class, 'update']);
        Route::patch('/courses/{course}/sections/{section}/lessons/{lesson}/quiz/status', [LessonQuizController::class, 'updateStatus']);
        Route::delete('/courses/{course}/sections/{section}/lessons/{lesson}/quiz', [LessonQuizController::class, 'destroy']);
        Route::post('/quizzes/{quiz}/questions', [QuizQuestionController::class, 'store']);
        Route::put('/quizzes/{quiz}/questions/{question}', [QuizQuestionController::class, 'update']);
        Route::delete('/quizzes/{quiz}/questions/{question}', [QuizQuestionController::class, 'destroy']);
        Route::post('/quizzes/{quiz}/attempts/start', [QuizAttemptController::class, 'start']);
        Route::post('/quizzes/{quiz}/attempts/{attempt}/submit', [QuizAttemptController::class, 'submit']);
        Route::get('/quizzes/{quiz}/results/me', [QuizResultController::class, 'me']);
        Route::get('/courses/{course}/sections/{section}/lessons/{lesson}/assignment', [LessonAssignmentController::class, 'show']);
        Route::post('/courses/{course}/sections/{section}/lessons/{lesson}/assignment', [LessonAssignmentController::class, 'store']);
        Route::put('/courses/{course}/sections/{section}/lessons/{lesson}/assignment', [LessonAssignmentController::class, 'update']);
        Route::patch('/courses/{course}/sections/{section}/lessons/{lesson}/assignment/status', [LessonAssignmentController::class, 'updateStatus']);
        Route::delete('/courses/{course}/sections/{section}/lessons/{lesson}/assignment', [LessonAssignmentController::class, 'destroy']);
        Route::post('/assignments/{assignment}/submissions', [AssignmentSubmissionController::class, 'store']);
        Route::post('/assignments/{assignment}/submissions/{submission}/files', [AssignmentSubmissionController::class, 'attachFile']);
        Route::post('/assignments/{assignment}/submissions/{submission}/submit', [AssignmentSubmissionController::class, 'submit']);
        Route::post('/assignments/{assignment}/submissions/{submission}/grade', [AssignmentGradingController::class, 'grade']);
        Route::get('/assignments/{assignment}/results/me', [AssignmentResultController::class, 'me']);

        Route::get('/discussions', [DiscussionThreadController::class, 'index']);
        Route::post('/discussions', [DiscussionThreadController::class, 'store']);
        Route::get('/discussions/reports', [DiscussionReportController::class, 'index']);
        Route::patch('/discussions/reports/{report}/resolve', [DiscussionReportController::class, 'resolve']);
        Route::patch('/discussions/reports/{report}/dismiss', [DiscussionReportController::class, 'dismiss']);
        Route::get('/discussions/{thread}', [DiscussionThreadController::class, 'show']);
        Route::put('/discussions/{thread}', [DiscussionThreadController::class, 'update']);
        Route::patch('/discussions/{thread}/lock', [DiscussionThreadController::class, 'lock']);
        Route::patch('/discussions/{thread}/unlock', [DiscussionThreadController::class, 'unlock']);
        Route::patch('/discussions/{thread}/pin', [DiscussionThreadController::class, 'pin']);
        Route::patch('/discussions/{thread}/unpin', [DiscussionThreadController::class, 'unpin']);
        Route::patch('/discussions/{thread}/archive', [DiscussionThreadController::class, 'archive']);
        Route::get('/discussions/{thread}/posts', [DiscussionPostController::class, 'index']);
        Route::post('/discussions/{thread}/posts', [DiscussionPostController::class, 'store']);
        Route::put('/discussions/{thread}/posts/{post}', [DiscussionPostController::class, 'update']);
        Route::delete('/discussions/{thread}/posts/{post}', [DiscussionPostController::class, 'destroy']);
        Route::post('/discussions/posts/{post}/report', [DiscussionReportController::class, 'store']);

        // Community
        Route::prefix('community')->group(function () {
            Route::get('/categories', [CommunityChannelController::class, 'index']);
            Route::get('/channels/{channel}', [CommunityChannelController::class, 'show']);
            Route::get('/channels/{channel}/threads', [CommunityChannelController::class, 'threads']);
            Route::post('/channels/{channel}/lock', [CommunityChannelController::class, 'lock']);
            Route::post('/channels/{channel}/unlock', [CommunityChannelController::class, 'unlock']);

            Route::post('/channels/{channel}/threads', [CommunityThreadController::class, 'store']);
            Route::get('/threads/{thread}', [CommunityThreadController::class, 'show']);
            Route::post('/threads/{thread}/follow', [CommunityThreadController::class, 'follow']);
            Route::post('/threads/{thread}/unfollow', [CommunityThreadController::class, 'unfollow']);
            Route::post('/threads/{thread}/mute', [CommunityThreadController::class, 'mute']);
            Route::post('/threads/{thread}/unmute', [CommunityThreadController::class, 'unmute']);

            Route::get('/channels/{channel}/messages', [CommunityMessageController::class, 'index']);
            Route::post('/channels/{channel}/messages', [CommunityMessageController::class, 'store'])->middleware('throttle:30,1');
            Route::post('/channels/{channel}/read', [CommunityMessageController::class, 'markRead']);
            Route::get('/messages/{message}', [CommunityMessageController::class, 'show']);
            Route::put('/messages/{message}', [CommunityMessageController::class, 'update']);
            Route::delete('/messages/{message}', [CommunityMessageController::class, 'destroy']);
            Route::post('/messages/{message}/pin', [CommunityMessageController::class, 'pin']);
            Route::post('/messages/{message}/unpin', [CommunityMessageController::class, 'unpin']);
            Route::post('/messages/{message}/highlight', [CommunityMessageController::class, 'highlight']);
            Route::post('/messages/{message}/unhighlight', [CommunityMessageController::class, 'unhighlight']);
            Route::post('/messages/{message}/official', [CommunityMessageController::class, 'official']);
            Route::post('/messages/{message}/official/remove', [CommunityMessageController::class, 'removeOfficial']);
            Route::post('/messages/{message}/solve', [CommunityMessageController::class, 'solve']);
            Route::post('/messages/{message}/unsolve', [CommunityMessageController::class, 'unsolve']);
            Route::post('/messages/{message}/accept', [CommunityMessageController::class, 'accept']);
            Route::post('/messages/{message}/unaccept', [CommunityMessageController::class, 'unaccept']);
            Route::get('/messages/{message}/seen-by', [CommunityMessageController::class, 'seenBy']);

            Route::post('/messages/{message}/reactions', [CommunityReactionController::class, 'store'])->middleware('throttle:60,1');
            Route::get('/bookmarks', [CommunityBookmarkController::class, 'index']);
            Route::post('/messages/{message}/bookmark', [CommunityBookmarkController::class, 'store']);
            Route::delete('/messages/{message}/bookmark', [CommunityBookmarkController::class, 'destroy']);

            Route::get('/search', [CommunitySearchController::class, 'index'])->middleware('throttle:30,1');

            Route::get('/moderation/reports', [CommunityModerationController::class, 'reports']);
            Route::patch('/moderation/reports/{report}', [CommunityModerationController::class, 'review']);
            Route::post('/moderation/members/{subject}/warn', [CommunityModerationController::class, 'warn']);
            Route::post('/moderation/members/{subject}/mute', [CommunityModerationController::class, 'mute']);
            Route::post('/moderation/members/{subject}/unmute', [CommunityModerationController::class, 'unmute']);
            Route::post('/moderation/members/{subject}/ban', [CommunityModerationController::class, 'ban']);
            Route::post('/moderation/members/{subject}/unban', [CommunityModerationController::class, 'unban']);
            Route::get('/moderation/members/{subject}/actions', [CommunityModerationController::class, 'actions']);

            Route::post('/presence/online', [CommunityPresenceController::class, 'online'])->middleware('throttle:60,1');
            Route::post('/presence/offline', [CommunityPresenceController::class, 'offline'])->middleware('throttle:60,1');
            Route::get('/presence/online-members', [CommunityPresenceController::class, 'onlineMembers']);
            Route::post('/channels/{channel}/typing', [CommunityPresenceController::class, 'typing'])->middleware('throttle:60,1');

            Route::get('/announcements', [CommunityAnnouncementController::class, 'index']);
            Route::post('/announcements', [CommunityAnnouncementController::class, 'store']);
            Route::get('/announcements/{announcement}', [CommunityAnnouncementController::class, 'show']);
            Route::put('/announcements/{announcement}', [CommunityAnnouncementController::class, 'update']);
            Route::post('/announcements/{announcement}/publish', [CommunityAnnouncementController::class, 'publish']);
            Route::delete('/announcements/{announcement}', [CommunityAnnouncementController::class, 'destroy']);

            Route::get('/notifications', [CommunityNotificationController::class, 'index']);
            Route::get('/notifications/unread', [CommunityNotificationController::class, 'unread']);
            Route::patch('/notifications/{notification}/read', [CommunityNotificationController::class, 'read']);
            Route::patch('/notifications/{notification}/archive', [CommunityNotificationController::class, 'archive']);

            Route::get('/gamification/me', [CommunityGamificationController::class, 'me']);
            Route::get('/gamification/leaderboard', [CommunityGamificationController::class, 'leaderboard']);

            Route::get('/stats', [CommunityStatsController::class, 'show']);
        });

        Route::post('/debug/client-error', [ClientDiagnosticsController::class, 'report']);

        Route::get('/audit-logs', [AuditLogController::class, 'index']);
        Route::get('/audit-logs/entity', [AuditLogController::class, 'entity']);
        Route::get('/activity-logs', [ActivityLogController::class, 'index']);
        Route::get('/activity-logs/me', [ActivityLogController::class, 'me']);

        Route::get('/users/metrics', [TenantUserController::class, 'metrics']);
        Route::get('/users/export', [TenantUserController::class, 'export']);
        Route::post('/users/bulk/delete', [TenantUserController::class, 'bulkDelete']);
        Route::post('/users/bulk/restore', [TenantUserController::class, 'bulkRestore']);
        Route::post('/users/bulk/activate', [TenantUserController::class, 'bulkActivate']);
        Route::post('/users/bulk/suspend', [TenantUserController::class, 'bulkSuspend']);
        Route::post('/users/{user}/restore', [TenantUserController::class, 'restore']);
        Route::post('/users/{user}/activate', [TenantUserController::class, 'activate']);
        Route::post('/users/{user}/suspend', [TenantUserController::class, 'suspend']);
        Route::post('/users/{user}/reset-password', [TenantUserController::class, 'resetPassword']);
        Route::post('/users/{user}/force-logout', [TenantUserController::class, 'forceLogout']);
        Route::get('/users/{user}/activities', [TenantUserController::class, 'activities']);
        Route::get('/users/{user}/sessions', [TenantUserController::class, 'sessions']);
        Route::delete('/users/{user}/sessions/{session}', [TenantUserController::class, 'revokeSession']);
        Route::get('/users', [TenantUserController::class, 'index']);
        Route::post('/users', [TenantUserController::class, 'store']);
        Route::get('/users/{user}', [TenantUserController::class, 'show']);
        Route::put('/users/{user}', [TenantUserController::class, 'update']);
        Route::patch('/users/{user}', [TenantUserController::class, 'update']);
        Route::delete('/users/{user}', [TenantUserController::class, 'destroy']);
        Route::get('/permissions', [RoleController::class, 'permissions']);
        Route::get('/permissions/matrix', [MatrixController::class, 'index']);
        Route::put('/permissions/matrix', [MatrixController::class, 'update']);
        Route::post('/permissions/matrix/clone', [MatrixController::class, 'clone']);
        Route::apiResource('roles', RoleController::class);

        Route::prefix('staff')->group(function (): void {
            Route::get('/catalog', [StaffAccessController::class, 'catalog']);
            Route::get('/members', [StaffAccessController::class, 'members']);
            Route::post('/members', [StaffAccessController::class, 'storeMember']);
            Route::put('/members/{id}', [StaffAccessController::class, 'updateMember'])->whereNumber('id');
            Route::delete('/members/{id}', [StaffAccessController::class, 'destroyMember'])->whereNumber('id');
            Route::post('/members/{id}/status', [StaffAccessController::class, 'updateMemberStatus'])->whereNumber('id');
            Route::get('/roles', [StaffAccessController::class, 'roles']);
            Route::post('/roles', [StaffAccessController::class, 'storeRole']);
            Route::put('/roles/{id}', [StaffAccessController::class, 'updateRole'])->whereNumber('id');
            Route::delete('/roles/{id}', [StaffAccessController::class, 'destroyRole'])->whereNumber('id');
        });

        // Teacher students management
        Route::get('/students', [StudentController::class, 'index']);
        Route::get('/students/metrics', [StudentController::class, 'metrics']);
        Route::post('/students', [StudentController::class, 'store']);
        Route::post('/students/invite', [StudentController::class, 'invite']);
        Route::post('/students/bulk-destroy', [StudentController::class, 'bulkDestroy']);
        Route::post('/students/bulk/activate', [StudentController::class, 'bulkActivate']);
        Route::post('/students/bulk/suspend', [StudentController::class, 'bulkSuspend']);
        Route::get('/students/{student}', [StudentController::class, 'show']);
        Route::post('/students/{student}/activate', [StudentController::class, 'activate']);
        Route::post('/students/{student}/suspend', [StudentController::class, 'suspend']);
        Route::get('/students/{student}/enrollments', [StudentController::class, 'enrollments']);
        Route::get('/students/{student}/analytics', [StudentController::class, 'analytics']);
        Route::delete('/students/{student}', [StudentController::class, 'destroy']);

        Route::get('/education-features', [EducationFeaturesController::class, 'index']);
        Route::put('/education-features', [EducationFeaturesController::class, 'update']);

        Route::get('/settings', [TenantSettingController::class, 'index']);
        Route::get('/settings/site', [TenantSettingController::class, 'site']);
        Route::put('/settings/site', [TenantSettingController::class, 'updateSite']);
        Route::get('/settings/platform', [TenantSettingController::class, 'platform']);
        Route::put('/settings/platform', [TenantSettingController::class, 'updatePlatformBranding']);
        Route::get('/settings/{group}', [TenantSettingController::class, 'show']);
        Route::put('/settings/{group}', [TenantSettingController::class, 'update']);

        Route::apiResource('teacher/news', NewsController::class)->names('teacher.news');
        Route::post('/teacher/news/reorder', [NewsController::class, 'reorder']);

        // Teacher SEO & Content Studio
        Route::get('/seo/overview', [SeoOverviewController::class, 'index']);
        Route::get('/seo/contents', [SeoContentController::class, 'index']);
        Route::post('/seo/contents', [SeoContentController::class, 'store']);
        Route::get('/seo/contents/{seoContent}', [SeoContentController::class, 'show']);
        Route::match(['put', 'patch'], '/seo/contents/{seoContent}', [SeoContentController::class, 'update']);
        Route::delete('/seo/contents/{seoContent}', [SeoContentController::class, 'destroy']);
        Route::post('/seo/contents/{seoContent}/publish', [SeoContentController::class, 'publish']);
        Route::post('/seo/contents/{seoContent}/unpublish', [SeoContentController::class, 'unpublish']);
        Route::post('/seo/contents/{seoContent}/archive', [SeoContentController::class, 'archive']);
        Route::post('/seo/contents/{seoContent}/restore', [SeoContentController::class, 'restore']);
        Route::get('/seo/contents/{seoContent}/revisions', [SeoContentController::class, 'revisions']);
        Route::get('/seo/link-search', [SeoLinkSearchController::class, 'index']);
        Route::get('/seo/keywords', [SeoKeywordController::class, 'index']);
        Route::post('/seo/keywords', [SeoKeywordController::class, 'store']);
        Route::get('/seo/keywords/{seoKeyword}', [SeoKeywordController::class, 'show']);
        Route::match(['put', 'patch'], '/seo/keywords/{seoKeyword}', [SeoKeywordController::class, 'update']);
        Route::delete('/seo/keywords/{seoKeyword}', [SeoKeywordController::class, 'destroy']);
        Route::get('/seo/settings', [SeoSettingController::class, 'show']);
        Route::put('/seo/settings', [SeoSettingController::class, 'update']);

        Route::apiResource('teacher/educational-stages', EducationalStageController::class)->names('teacher.educational-stages');
        Route::post('/teacher/educational-stages/reorder', [EducationalStageController::class, 'reorder']);

        Route::apiResource('teacher/subjects', SubjectController::class)->names('teacher.subjects');
        Route::post('/teacher/subjects/reorder', [SubjectController::class, 'reorder']);

        // Tenant payment log (all gateway payments: courses + wallet top-ups)
        Route::get('/teacher/payment-logs/export', [PaymentLogController::class, 'export']);
        Route::get('/teacher/payment-logs/{paymentLog}', [PaymentLogController::class, 'show'])->whereNumber('paymentLog');
        Route::get('/teacher/payment-logs', [PaymentLogController::class, 'index']);

        // Teacher recharge codes (wallet top-ups)
        Route::apiResource('teacher/recharge-codes', RechargeCodeController::class)->names('teacher.recharge-codes');
        Route::post('/teacher/recharge-codes/generate', [RechargeCodeController::class, 'generate']);
        Route::patch('/teacher/recharge-codes/{rechargeCode}/status', [RechargeCodeController::class, 'toggleStatus']);

        Route::get('/domains', [TenantDomainController::class, 'index']);
        Route::post('/domains', [TenantDomainController::class, 'store']);
        Route::put('/domains/{tenantDomain}', [TenantDomainController::class, 'update']);
        Route::post('/domains/{tenantDomain}/verify', [TenantDomainController::class, 'verify']);
        Route::delete('/domains/{tenantDomain}', [TenantDomainController::class, 'destroy']);

        Route::get('/integrations', [TenantIntegrationController::class, 'index']);
        Route::post('/integrations', [TenantIntegrationController::class, 'store']);
        Route::put('/integrations/{tenantIntegration}', [TenantIntegrationController::class, 'update']);
        Route::delete('/integrations/{tenantIntegration}', [TenantIntegrationController::class, 'destroy']);

        // Exam Bank routes
        Route::prefix('exam-bank')->name('exam-bank.')->group(function () {
            Route::get('/questions/metrics', [QuestionController::class, 'metrics']);
            Route::apiResource('questions', QuestionController::class);
            // Image question: teacher uploads the question image as-is (no OCR/Vision).
            Route::post('/questions/{question}/scan', [ScannedQuestionController::class, 'store']);
            Route::delete('/questions/{question}/scan', [ScannedQuestionController::class, 'destroy']);
            Route::post('/questions/bulk/delete', [QuestionController::class, 'bulkDelete']);
            Route::post('/questions/bulk/restore', [QuestionController::class, 'bulkRestore']);
            Route::post('/questions/bulk/duplicate', [QuestionController::class, 'bulkDuplicate']);
            Route::post('/questions/bulk/archive', [QuestionController::class, 'bulkArchive']);
            Route::post('/questions/bulk/move-category', [QuestionController::class, 'bulkMoveCategory']);

            Route::get('/categories/tree', [QuestionCategoryController::class, 'tree']);
            Route::apiResource('categories', QuestionCategoryController::class);
            Route::post('/categories/{category}/restore', [QuestionCategoryController::class, 'restore']);

            Route::apiResource('banks', QuestionBankController::class);
            Route::patch('/banks/{bank}/status', [QuestionBankController::class, 'updateStatus']);
            Route::post('/banks/{bank}/restore', [QuestionBankController::class, 'restore']);

            Route::get('/exams/metrics', [ExamController::class, 'metrics']);
            Route::get('/exams/recent', [ExamController::class, 'recent']);
            Route::get('/exams/pinned', [ExamController::class, 'pinned']);
            Route::get('/exams/favorites', [ExamController::class, 'favorites']);
            Route::apiResource('exams', ExamController::class);
            Route::patch('/exams/{exam}/status', [ExamController::class, 'updateStatus']);
            Route::patch('/exams/{exam}/publish', [ExamController::class, 'publish']);
            Route::patch('/exams/{exam}/archive', [ExamController::class, 'archive']);
            Route::post('/exams/{exam}/restore', [ExamController::class, 'restore']);
            Route::post('/exams/{exam}/duplicate', [ExamController::class, 'duplicate']);
            Route::post('/exams/{exam}/pin', [ExamController::class, 'togglePinned']);
            Route::post('/exams/{exam}/feature', [ExamController::class, 'toggleFeatured']);
            Route::post('/exams/{exam}/favorite', [ExamController::class, 'toggleFavorite']);
            Route::post('/exams/bulk/delete', [ExamController::class, 'bulkDelete']);
            Route::post('/exams/bulk/restore', [ExamController::class, 'bulkRestore']);
            Route::post('/exams/bulk/duplicate', [ExamController::class, 'bulkDuplicate']);
            Route::post('/exams/bulk/archive', [ExamController::class, 'bulkArchive']);
            Route::post('/exams/bulk/publish', [ExamController::class, 'bulkPublish']);

            Route::get('/exams/{exam}/questions', [ExamController::class, 'questions']);
            Route::post('/exams/{exam}/questions', [ExamController::class, 'addQuestion']);
            Route::put('/exams/{exam}/questions', [ExamController::class, 'setQuestions']);
            Route::post('/exams/{exam}/questions/reorder', [ExamController::class, 'reorderQuestions']);
            Route::put('/exams/{exam}/questions/{question}', [ExamController::class, 'updateQuestionLink']);
            Route::delete('/exams/{exam}/questions/{question}', [ExamController::class, 'removeQuestion']);

            Route::get('/analytics/overview', [ExamAnalyticsController::class, 'overview']);
            Route::get('/exams/{exam}/analytics', [ExamAnalyticsController::class, 'exam']);
            Route::get('/grading/overview', [ExamManualGradingController::class, 'overview']);
        });

        Route::get('/categories/tree', [CategoryController::class, 'tree']);
        Route::get('/categories/metrics', [CategoryController::class, 'metrics']);
        Route::get('/categories/export', [CategoryController::class, 'export']);
        Route::post('/categories/{category}/restore', [CategoryController::class, 'restore']);
        Route::post('/categories/{category}/force-delete', [CategoryController::class, 'forceDelete']);
        Route::post('/categories/{category}/duplicate', [CategoryController::class, 'duplicate']);
        Route::post('/categories/{category}/feature', [CategoryController::class, 'feature']);
        Route::post('/categories/{category}/activate', [CategoryController::class, 'activate']);
        Route::apiResource('categories', CategoryController::class);
        Route::apiResource('tags', TagController::class);
    });
});

Route::middleware(['auth:sanctum', 'platform.token', 'platform.admin'])
    ->prefix('platform')
    ->group(function () {
        Route::get('/stats', [PlatformStatsController::class, 'index']);
        Route::get('/billing-wallets', [BillingWalletController::class, 'index']);
        Route::get('/billing-topups', [\App\Http\Controllers\Api\v1\Platform\BillingTopupAdminController::class, 'index']);
        Route::put('/billing-topups/methods', [\App\Http\Controllers\Api\v1\Platform\BillingTopupAdminController::class, 'setMethod']);
        Route::put('/billing-topups/transfer-details', [\App\Http\Controllers\Api\v1\Platform\BillingTopupAdminController::class, 'setTransfer']);
        Route::put('/billing-topups/gateway-fees', [\App\Http\Controllers\Api\v1\Platform\BillingTopupAdminController::class, 'setGatewayFee']);
        Route::put('/billing-topups/notification-webhooks', [\App\Http\Controllers\Api\v1\Platform\BillingTopupAdminController::class, 'setNotificationWebhook']);
        Route::put('/billing-topups/document-branding', [\App\Http\Controllers\Api\v1\Platform\BillingTopupAdminController::class, 'setDocumentBranding']);
        Route::post('/billing-topups/vouchers', [\App\Http\Controllers\Api\v1\Platform\BillingTopupAdminController::class, 'generateVouchers'])->middleware('throttle:10,1');
        Route::post('/billing-topups/vouchers/{batch}/revoke', [\App\Http\Controllers\Api\v1\Platform\BillingTopupAdminController::class, 'revokeBatch'])->whereNumber('batch');
        Route::post('/billing-topups/packages', [\App\Http\Controllers\Api\v1\Platform\BillingTopupAdminController::class, 'savePackage']);
        Route::put('/billing-topups/packages/{package}', [\App\Http\Controllers\Api\v1\Platform\BillingTopupAdminController::class, 'savePackage'])->whereNumber('package');
        Route::post('/billing-topups/requests/{topup}/review', [\App\Http\Controllers\Api\v1\Platform\BillingTopupAdminController::class, 'review'])->whereNumber('topup');
        Route::get('/billing-topups/requests/{topup}/receipt', [\App\Http\Controllers\Api\v1\Platform\BillingTopupAdminController::class, 'receipt'])->whereNumber('topup')->middleware('signed')->name('platform.billing.topups.receipt');
        Route::put('/billing-topups/tenants/{tenant}/postpaid', [\App\Http\Controllers\Api\v1\Platform\BillingTopupAdminController::class, 'setPostpaid'])->whereNumber('tenant');
        Route::put('/billing-topups/tenants/{tenant}/wallet-policy', [\App\Http\Controllers\Api\v1\Platform\BillingTopupAdminController::class, 'setWalletPolicy'])->whereNumber('tenant');
        Route::get('/billing-topups/tenants/{tenant}/wallet-policy', [\App\Http\Controllers\Api\v1\Platform\BillingTopupAdminController::class, 'getWalletPolicy'])->whereNumber('tenant');
        Route::post('/billing-topups/tenants/{tenant}/invoices', [\App\Http\Controllers\Api\v1\Platform\BillingTopupAdminController::class, 'generateInvoice'])->whereNumber('tenant');
        Route::get('/bunny-usage', [BunnyUsageAdminController::class, 'index']);
        Route::get('/bunny-usage/audit', [BunnyUsageAdminController::class, 'auditLog']);
        Route::post('/bunny-usage/previews/{preview}/recheck', [BunnyUsageAdminController::class, 'recheckPreview'])->whereNumber('preview');
        Route::get('/bunny-usage/snapshots/{snapshot}', [BunnyUsageAdminController::class, 'snapshot']);
        Route::put('/bunny-usage/charging-mode', [BunnyUsageAdminController::class, 'setMode']);
        Route::post('/bunny-usage/pricing', [BunnyUsageAdminController::class, 'storePricing']);
        Route::post('/bunny-usage/invoice-checks', [BunnyUsageAdminController::class, 'invoiceCheck']);
        Route::put('/bunny-usage/region-mappings', [BunnyUsageAdminController::class, 'storeRegionMapping']);
        Route::put('/bunny-usage/storage-pricing-mode', [BunnyUsageAdminController::class, 'setStoragePricingMode']);
        Route::get('/billing-wallets/{tenant}/transactions', [BillingWalletController::class, 'transactions']);
        Route::post('/billing-wallets/{tenant}/allocations', [BillingWalletController::class, 'allocate'])->middleware('throttle:30,1');
        Route::get('/bunny-prepaid', [\App\Http\Controllers\Api\Platform\BunnyPrepaidController::class, 'index']);
        Route::post('/bunny-prepaid/allocate/{tenant}', [\App\Http\Controllers\Api\Platform\BunnyPrepaidController::class, 'allocate'])->whereNumber('tenant')->middleware('throttle:30,1');
        Route::post('/bunny-prepaid/sync-charges', [\App\Http\Controllers\Api\Platform\BunnyPrepaidController::class, 'syncCharges'])->middleware('throttle:10,1');
        Route::get('/bunny-prepaid/vouchers', [\App\Http\Controllers\Api\Platform\BunnyPrepaidController::class, 'vouchers']);
        Route::post('/bunny-prepaid/vouchers/generate', [\App\Http\Controllers\Api\Platform\BunnyPrepaidController::class, 'generateVouchers'])->middleware('throttle:20,1');
        Route::post('/billing-topups/vouchers/{batch}/revoke', [\App\Http\Controllers\Api\v1\Platform\BillingTopupAdminController::class, 'revokeBatch'])->whereNumber('batch');
        Route::get('/tenants', [TenantController::class, 'index']);
        Route::post('/tenants', [TenantController::class, 'store']);
        Route::get('/tenants/{tenant}', [TenantController::class, 'show']);
        Route::put('/tenants/{tenant}', [TenantController::class, 'update']);
        Route::delete('/tenants/{tenant}', [TenantController::class, 'destroy']);
        Route::post('/tenants/bulk/delete', [TenantController::class, 'bulkDestroy']);
        Route::get('/audit-logs', [PlatformAuditController::class, 'index']);
        Route::apiResource('admins', PlatformAdminController::class);

        Route::prefix('plans')->group(function () {
            Route::get('/', [PlatformPlanController::class, 'index']);
            Route::post('/', [PlatformPlanController::class, 'store']);
            Route::get('/metrics', [PlatformPlanController::class, 'metrics']);
            Route::post('/bulk/delete', [PlatformPlanController::class, 'bulkDestroy']);
            Route::get('/{platformPlan}', [PlatformPlanController::class, 'show']);
            Route::put('/{platformPlan}', [PlatformPlanController::class, 'update']);
            Route::delete('/{platformPlan}', [PlatformPlanController::class, 'destroy']);
            Route::post('/{platformPlan}/activate', [PlatformPlanController::class, 'activate']);
            Route::post('/{platformPlan}/deactivate', [PlatformPlanController::class, 'deactivate']);
            Route::post('/{platformPlan}/archive', [PlatformPlanController::class, 'archive']);
            Route::post('/{platformPlan}/duplicate', [PlatformPlanController::class, 'duplicate']);
        });

        Route::prefix('bunny-settings')->group(function () {
            Route::get('/', [PlatformBunnySettingController::class, 'index']);
            Route::get('/health', [PlatformBunnySettingController::class, 'health']);
            Route::post('/verify', [PlatformBunnySettingController::class, 'verify']);
            Route::post('/rotate-secrets', [PlatformBunnySettingController::class, 'rotate']);
            Route::post('/reveal', [PlatformBunnySettingController::class, 'reveal']);
            Route::post('/disable', [PlatformBunnySettingController::class, 'disable']);
            Route::post('/reset', [PlatformBunnySettingController::class, 'reset']);
            Route::delete('/credentials', [PlatformBunnySettingController::class, 'deleteCredentials']);
            Route::put('/', [PlatformBunnySettingController::class, 'update']);
        });

        Route::prefix('usage')->group(function () {
            Route::get('/tenants/{tenant}/current', [UsageController::class, 'current']);
            Route::get('/tenants/{tenant}/history', [UsageController::class, 'history']);
            Route::get('/tenants/{tenant}/snapshot', [UsageController::class, 'snapshot']);
            Route::get('/tenants/{tenant}/quota', [UsageController::class, 'quota']);
            Route::get('/tenants/{tenant}/remaining', [UsageController::class, 'remaining']);
            Route::get('/tenants/{tenant}/sync-status', [UsageController::class, 'syncStatus']);
            Route::post('/tenants/{tenant}/sync', [UsageController::class, 'sync']);
            Route::get('/tenants/{tenant}/verify', [UsageController::class, 'verify']);
        });

        Route::prefix('bunny-center')->group(function () {
            Route::get('/billing/account', [BunnyBillingController::class, 'account']);
            Route::get('/billing/tenants', [BunnyBillingController::class, 'tenants']);
            Route::get('/billing/tenants/{tenant}', [BunnyBillingController::class, 'overview']);
            Route::post('/billing/tenants/{tenant}/settlements', [BunnyBillingController::class, 'settle']);
            Route::get('/billing/tenants/{tenant}/settlements/{settlement}', [BunnyBillingController::class, 'settlementItems']);
            Route::delete('/billing/tenants/{tenant}/videos/{video}', [BunnyBillingController::class, 'deleteVideo']);
            Route::get('/metrics', [BunnyCenterController::class, 'metrics']);
            Route::get('/health', [BunnyCenterController::class, 'health']);
            Route::get('/usage-report', [BunnyCenterController::class, 'usageReport']);
            Route::get('/top-consumers', [BunnyCenterController::class, 'topConsumers']);
            Route::get('/alerts', [BunnyCenterController::class, 'alerts']);
            Route::get('/sync-jobs', [BunnyCenterController::class, 'syncJobs']);
            Route::get('/tenants', [BunnyCenterController::class, 'tenants']);
            Route::get('/storage-history', [BunnyCenterController::class, 'storageHistory']);
            Route::get('/bandwidth-history', [BunnyCenterController::class, 'bandwidthHistory']);
            Route::get('/views-history', [BunnyCenterController::class, 'viewsHistory']);
        });

        Route::prefix('domains')->group(function () {
            Route::get('/', [PlatformDomainController::class, 'index']);
            Route::post('/', [PlatformDomainController::class, 'store']);
            Route::get('/{tenantDomain}', [PlatformDomainController::class, 'show']);
            Route::put('/{tenantDomain}', [PlatformDomainController::class, 'update']);
            Route::delete('/{tenantDomain}', [PlatformDomainController::class, 'destroy']);
            Route::post('/{tenantDomain}/verify', [PlatformDomainController::class, 'verify']);
            Route::post('/{tenantDomain}/refresh-status', [PlatformDomainController::class, 'refreshStatus']);
            Route::post('/{tenantDomain}/renew-ssl', [PlatformDomainController::class, 'renewSsl']);
            Route::post('/bulk/delete', [PlatformDomainController::class, 'bulkDelete']);
        });
    });

Route::get('/diag/ping', function () {
    return response()->json(['ok' => true, 'time' => now()->toIso8601String()]);
});

use App\Http\Controllers\Api\v1\Platform\BunnyDebugController;

Route::post('/diag/bunny-test', [BunnyDebugController::class, 'test']);





