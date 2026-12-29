/**
 * Centralized route paths. Always reference these instead of hardcoding strings.
 */
export const routes = {
  // Public
  home: "/",
  publicCourse: "/courses",
  publicServices: "/services",
  publicProjects: "/projects",
  // Auth
  tenantLogin: "/tenant-login",
  // Teacher control panel (tenant dashboard) — all under /teacher/
  dashboard: "/teacher/dashboard",
  dashboardCourses: "/teacher/courses",
  dashboardCategories: "/teacher/categories",
  dashboardSections: "/teacher/sections",
  dashboardLessons: "/teacher/lessons",
  dashboardStudents: "/teacher/students",
  dashboardContent: "/teacher/content",
  dashboardBlog: "/teacher/blog",
  dashboardBlogDesign: "/teacher/settings/blog-design",
  dashboardServices: "/teacher/services",
  dashboardProjects: "/teacher/projects",
  dashboardPaymentHistory: "/teacher/payment-history",
  dashboardBunnyWallet: "/teacher/bunny-wallet",
  // Teacher SEO & Content Studio — under /teacher/seo/
  seoStudio: "/teacher/seo",
  seoContent: "/teacher/seo/content",
  seoContentNew: "/teacher/seo/content/new",
  seoContentEdit: "/teacher/seo/content/[id]/edit",
  seoKeywords: "/teacher/seo/keywords",
  seoFaqs: "/teacher/seo/faqs",
  seoSettings: "/teacher/seo/settings",
  /** Legacy route — redirects to the non-video media library. */
  dashboardMedia: "/teacher/media",
  dashboardVideoLibrary: "/teacher/video-library",
  dashboardMediaLibrary: "/teacher/media-library",
  dashboardExams: "/teacher/exams",
  dashboardGrading: "/teacher/grading",
  dashboardRechargeCodes: "/teacher/recharge-codes",
  dashboardBilling: "/teacher/billing",
  dashboardDiscussions: "/teacher/discussions",
  dashboardNotifications: "/teacher/notifications",
  dashboardAnalytics: "/teacher/analytics",
  dashboardCertificates: "/teacher/certificates",
  dashboardActivityLog: "/teacher/activity-log",
  dashboardAuditLog: "/teacher/audit-log",
  dashboardCalendar: "/teacher/calendar",
  dashboardProfile: "/teacher/profile",
  dashboardHelp: "/teacher/help",
  dashboardSettings: "/teacher/settings",
  dashboardSiteSettings: "/teacher/settings/site",
  dashboardBranding: "/teacher/settings/branding",
  dashboardStudentFields: "/teacher/settings/student-fields",
  dashboardEducationFeatures: "/teacher/settings/education-features",
  dashboardGoogleAuthSettings: "/teacher/settings/google-auth",
  teacherLegal: "/teacher/settings/legal",
  teacherFooter: "/teacher/settings/footer",
  teacherAbout: "/teacher/settings/about",
  publicAbout: "/about",
  publicPrivacy: "/privacy",
  publicTerms: "/terms",
  // Student control panel (learner dashboard) — under /student/
  studentDashboard: "/student/dashboard",
  studentSettings: "/student/settings",
  // Student community — under /community
  community: "/community",
  communityThread: "/community/threads",
  homepageNews: "/teacher/homepage/news",
  homepageHero: "/teacher/homepage/hero",
  homepageWhyChooseUs: "/teacher/homepage/why-choose-us",
  homepageEducationalStages: "/teacher/homepage/educational-stages",
  homepageCommunity: "/teacher/homepage/community",
  homepageCoursesPage: "/teacher/homepage/courses-page",
  dashboardRolePermissionMatrix: "/teacher/role-permission-matrix",
  dashboardRoles: "/teacher/roles",
  dashboardUsers: "/teacher/users",
  dashboardStaff: "/teacher/staff",
  dashboardPermissions: "/teacher/permissions",
  // Tenant-specific route aliases
  tenantDashboard: "/teacher/dashboard",
  tenantCourses: "/teacher/courses",
  tenantSections: "/teacher/sections",
  tenantLessons: "/teacher/lessons",
  tenantStudents: "/teacher/students",
  tenantInstructors: "/teacher/instructors",
  tenantSettings: "/teacher/settings",
  // Platform Super Admin (separate from tenant system)
  superadminLogin: "/superadmin/login",
  superadminDashboard: "/superadmin/dashboard",
  superadminPlans: "/superadmin/dashboard/plans",
  superadminTenants: "/superadmin/dashboard/tenants",
  superadminDomains: "/superadmin/dashboard/domains",
  superadminBunnySettings: "/superadmin/dashboard/bunny-settings",
  superadminBunnyCenter: "/superadmin/dashboard/bunny-center",
} as const;

export type RoutePath = (typeof routes)[keyof typeof routes];

/** True when the path belongs to the platform super-admin app (not tenant dashboard). */
export function isSuperAdminPath(pathname: string): boolean {
  return pathname === routes.superadminLogin
    || pathname.startsWith(`${routes.superadminDashboard}`)
    || pathname.startsWith("/superadmin/");
}
