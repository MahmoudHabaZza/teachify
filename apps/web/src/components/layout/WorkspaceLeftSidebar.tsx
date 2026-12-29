"use client";

import { Suspense, useCallback, useEffect, useState, type ComponentProps } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import {
  Pin,
  Star,
  Layout,
  Palette,
  Globe,
  MessagesSquare,
  PanelLeftClose,
  PanelLeftOpen,
  ClipboardList,
  GripVertical,
  Images,
  Video,
  Megaphone,
  MessageSquare,
  Home,
  User,
  Award,
  GraduationCap,
  TicketCheck,
  CreditCard,
  ReceiptText,
  ImageIcon,
  Search,
  ClipboardCheck,
  ShieldCheck,
  Scale,
  PanelBottom,
  Compass,
  Newspaper,
  BriefcaseBusiness,
  UsersRound,
  FolderKanban,
  Info,
  Mail,
  LogIn,
  SlidersHorizontal,
  Rabbit,
} from "lucide-react";
import { StudioButton } from "@/components/studio/primitives/StudioButton";
import { StudioSidebarSection } from "@/components/studio/navigation/StudioSidebarSection";
import { StudioSidebarItem } from "@/components/studio/navigation/StudioSidebarItem";
import { useWorkspaceStore } from "@/stores/workspace.store";
import { routes } from "@/constants/routes";
import { cn } from "@/lib/cn";
import { useCan } from "@/hooks/useCan";
import { useTenantContext } from "@/providers/TenantProvider";
import { isInstructorWorkspacePath } from "@/lib/workspace-mode";
import { InstructorSidebarNavigation } from "@/features/instructors/InstructorSidebarNavigation";

const COLLAPSED_WIDTH = 68;
const MIN_WIDTH = 220;
const MAX_WIDTH = 400;

function PermissionSidebarItem({ permission, fallbackPermission, ...props }: ComponentProps<typeof StudioSidebarItem> & { permission: string; fallbackPermission?: string }) {
  const allowed = useCan(permission);
  const fallbackAllowed = useCan(fallbackPermission ?? "__unavailable_permission__");
  return allowed || fallbackAllowed ? <StudioSidebarItem {...props} /> : null;
}

function LegalPageItems({
  collapsed,
  pathname,
  onNavigate,
}: {
  collapsed: boolean;
  pathname: string;
  onNavigate: (href: string) => void;
}) {
  const searchParams = useSearchParams();
  const tab = searchParams.get("tab");

  return (
    <>
      <StudioSidebarItem
        icon={<ShieldCheck className="h-4 w-4" />}
        label="سياسة الخصوصية"
        active={pathname.startsWith(routes.teacherLegal) && tab !== "terms"}
        collapsed={collapsed}
        onClick={() => onNavigate(`${routes.teacherLegal}?tab=privacy`)}
      />
      <StudioSidebarItem
        icon={<Scale className="h-4 w-4" />}
        label="شروط الاستخدام"
        active={pathname.startsWith(routes.teacherLegal) && tab === "terms"}
        collapsed={collapsed}
        onClick={() => onNavigate(`${routes.teacherLegal}?tab=terms`)}
      />
    </>
  );
}

export function WorkspaceLeftSidebar() {
  const router = useRouter();
  const pathname = usePathname();
  const instructorMode = isInstructorWorkspacePath(pathname);
  const { activeTenant } = useTenantContext();
  const instructorsEnabled = activeTenant?.feature_flags?.has_instructors === true;
  const blogEnabled = activeTenant?.feature_flags?.has_blog === true;
  const servicesEnabled = activeTenant?.feature_flags?.has_services === true;
  const projectsEnabled = activeTenant?.feature_flags?.has_projects === true;
  const canManageTenant = useCan("tenant.manage");
  const educationalStagesEnabled = activeTenant?.feature_flags?.has_educational_stages !== false;
  const canManageEducationFeatures = useCan("education_features.manage");
  const canManagePaymentGateway = useCan("payment-gateway.manage");
  const canSeeStaffManagement = useCan("users.view") && useCan("permissions.manage");
  const {
    leftSidebarOpen,
    leftSidebarWidth,
    leftSidebarCollapsed,
    mobileMenuOpen,
    setLeftSidebarWidth,
    setLeftSidebarCollapsed,
    setMobileMenuOpen,
  } = useWorkspaceStore();

  const handleNavigate = useCallback(
    (href: string) => {
      router.push(href);
      if (mobileMenuOpen) setMobileMenuOpen(false);
    },
    [router, mobileMenuOpen, setMobileMenuOpen],
  );

  const [isResizing, setIsResizing] = useState(false);
  const isRTL = typeof document !== "undefined"
    ? document.documentElement.dir === "rtl"
    : true;

  const currentWidth = leftSidebarCollapsed ? COLLAPSED_WIDTH : leftSidebarWidth;

  const handleCollapseToggle = useCallback(() => {
    setLeftSidebarCollapsed(!leftSidebarCollapsed);
  }, [leftSidebarCollapsed, setLeftSidebarCollapsed]);

  const handleResizeStart = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      setIsResizing(true);
      const startX = e.clientX;
      const startWidth = leftSidebarWidth;

      const handleMouseMove = (ev: MouseEvent) => {
        const delta = ev.clientX - startX;
        const newWidth = isRTL
          ? startWidth - delta
          : startWidth + delta;
        setLeftSidebarWidth(Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, newWidth)));
      };

      const handleMouseUp = () => {
        setIsResizing(false);
        document.removeEventListener("mousemove", handleMouseMove);
        document.removeEventListener("mouseup", handleMouseUp);
      };

      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
    },
    [leftSidebarWidth, setLeftSidebarWidth, isRTL],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "[" && e.metaKey) {
        e.preventDefault();
        handleCollapseToggle();
      }
    },
    [handleCollapseToggle],
  );

  useEffect(() => {
    if (!leftSidebarOpen) {
      setLeftSidebarCollapsed(true);
    }
  }, [leftSidebarOpen, setLeftSidebarCollapsed]);

  return (
    <aside
      className={cn(
        "relative flex h-full flex-col overflow-hidden border-s border-studio-border bg-studio-glass-sidebar backdrop-blur-xl transition-[width] duration-300 ease-in-out",
        isResizing && "select-none",
      )}
      style={{ width: currentWidth }}
      role="navigation"
      aria-label="القائمة الجانبية"
      onKeyDown={handleKeyDown}
      dir="auto"
    >
        {/* Resize handle (only when expanded) */}
        {!leftSidebarCollapsed && (
          <div
            onMouseDown={handleResizeStart}
            className={cn(
              "absolute top-0 z-20 flex w-3 cursor-col-resize items-center justify-center transition-colors hover:bg-studio-accent/20",
              isResizing && "bg-studio-accent/20",
              isRTL ? "start-0" : "end-0",
            )}
            style={{ height: "100%" }}
            role="separator"
            aria-orientation="vertical"
            aria-label="تغيير عرض القائمة"
            tabIndex={0}
          >
            <GripVertical className="h-4 w-4 text-studio-fg-subtle" aria-hidden="true" />
          </div>
        )}

        {/* Content */}
        <div className="flex flex-col h-full overflow-hidden">
          {/* Top section */}
          <div className="flex shrink-0 items-center justify-between border-b border-studio-border px-3 py-3">
            {!leftSidebarCollapsed && (
              <span className="text-xs font-semibold text-studio-fg-muted px-1">
                مساحة العمل
              </span>
            )}
            <StudioButton
              variant="ghost"
              size="icon"
              onClick={handleCollapseToggle}
              aria-label={leftSidebarCollapsed ? "توسيع القائمة" : "طي القائمة"}
            >
              {leftSidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </StudioButton>
          </div>

          {/* Scrollable nav area */}
          <div className="flex-1 overflow-y-auto studio-scrollbar py-2">
            {/* Workspace Switcher — tenant admin only */}
            {!instructorMode && (
              <StudioSidebarSection label={leftSidebarCollapsed ? undefined : "التبديل"} collapsed={leftSidebarCollapsed}>
                <StudioSidebarItem
                  icon={<Layout className="h-4 w-4" />}
                  label="مساحة العمل"
                  collapsed={leftSidebarCollapsed}
                  onClick={() => handleNavigate(routes.tenantDashboard)}
                />
              </StudioSidebarSection>
            )}

            {instructorMode ? (
              <InstructorSidebarNavigation
                collapsed={leftSidebarCollapsed}
                pathname={pathname}
                onNavigate={handleNavigate}
              />
            ) : (
              <>
            {/* Navigation */}
            <StudioSidebarSection label={leftSidebarCollapsed ? undefined : "التنقل"} collapsed={leftSidebarCollapsed}>
              <StudioSidebarItem
                icon={<Home className="h-4 w-4" />}
                label="الرئيسية"
                active={pathname === routes.dashboard}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.dashboard)}
              />
              <PermissionSidebarItem permission="courses.view"
                icon={<Layout className="h-4 w-4" />}
                label="الكورسات"
                active={pathname.startsWith("/teacher/courses")}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate("/teacher/courses")}
              />
              {instructorsEnabled && (
                <PermissionSidebarItem permission="tenant.manage"
                  icon={<GraduationCap className="h-4 w-4" />}
                  label="المدربون"
                  active={pathname.startsWith(routes.tenantInstructors)}
                  collapsed={leftSidebarCollapsed}
                  onClick={() => handleNavigate(routes.tenantInstructors)}
                />
              )}
              <PermissionSidebarItem permission="media.view"
                icon={<Video className="h-4 w-4" />}
                label="مكتبة الفيديوهات"
                active={pathname.startsWith(routes.dashboardVideoLibrary)}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.dashboardVideoLibrary)}
              />
              <PermissionSidebarItem permission="media.view"
                icon={<Images className="h-4 w-4" />}
                label="مكتبة الوسائط"
                active={pathname.startsWith(routes.dashboardMediaLibrary)}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.dashboardMediaLibrary)}
              />
              <PermissionSidebarItem permission="exams.view"
                icon={<ClipboardList className="h-4 w-4" />}
                label="مكتبة الاختبارات"
                active={pathname.startsWith("/teacher/exams")}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.dashboardExams)}
              />
              <PermissionSidebarItem permission="exams.update"
                icon={<ClipboardCheck className="h-4 w-4" />}
                label="تصحيح إجابات الطلاب"
                active={
                  pathname.startsWith(routes.dashboardGrading) ||
                  pathname.includes("/grading")
                }
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.dashboardGrading)}
              />
              <PermissionSidebarItem permission="users.view"
                icon={<GraduationCap className="h-4 w-4" />}
                label="الطلاب"
                active={pathname.startsWith("/teacher/students")}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.dashboardStudents)}
              />
              {canSeeStaffManagement && <StudioSidebarItem icon={<UsersRound className="h-4 w-4" />} label={"موظفون وأدوار"} active={pathname.startsWith(routes.dashboardStaff)} collapsed={leftSidebarCollapsed} onClick={() => handleNavigate(routes.dashboardStaff)} />}
              <PermissionSidebarItem permission="certificates.view"
                icon={<Award className="h-4 w-4" />}
                label="الشهادات"
                active={pathname.startsWith(routes.dashboardCertificates)}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.dashboardCertificates)}
              />
              <PermissionSidebarItem permission="recharge-codes.manage"
                icon={<TicketCheck className="h-4 w-4" />}
                label="أكواد الشحن"
                active={pathname.startsWith("/teacher/recharge-codes")}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.dashboardRechargeCodes)}
              />
              <StudioSidebarItem
                icon={<Rabbit className="h-4 w-4" />}
                label="استهلاك فيديوهات Bunny والرصيد"
                active={pathname.startsWith(routes.dashboardBunnyWallet)}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.dashboardBunnyWallet)}
              />
            </StudioSidebarSection>

            {/* Pinned area */}
            <StudioSidebarSection label={leftSidebarCollapsed ? undefined : "المثبت"} collapsed={leftSidebarCollapsed}>
              <StudioSidebarItem
                icon={<Pin className="h-4 w-4" />}
                label="مساحة مثبتة"
                collapsed={leftSidebarCollapsed}
              />
            </StudioSidebarSection>

            {/* Favorites placeholder */}
            <StudioSidebarSection label={leftSidebarCollapsed ? undefined : "المفضلة"} collapsed={leftSidebarCollapsed}>
              <StudioSidebarItem
                icon={<Star className="h-4 w-4" />}
                label="سيتم إضافة المفضلة"
                collapsed={leftSidebarCollapsed}
              />
            </StudioSidebarSection>

            {/* Settings */}
            <StudioSidebarSection label={leftSidebarCollapsed ? undefined : "الإعدادات"} collapsed={leftSidebarCollapsed}>
              {canManageEducationFeatures && (
                <StudioSidebarItem
                  icon={<SlidersHorizontal className="h-4 w-4" />}
                  label="إعدادات التعليم"
                  active={pathname.startsWith(routes.dashboardEducationFeatures)}
                  collapsed={leftSidebarCollapsed}
                  onClick={() => handleNavigate(routes.dashboardEducationFeatures)}
                />
              )}
              <StudioSidebarItem
                icon={<Search className="h-4 w-4" />}
                label="إعدادات SEO"
                active={pathname.startsWith(routes.seoSettings)}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.seoSettings)}
              />
              <StudioSidebarItem
                icon={<Globe className="h-4 w-4" />}
                label="إعدادات الموقع"
                active={pathname.startsWith(routes.dashboardSiteSettings)}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.dashboardSiteSettings)}
              />
              <StudioSidebarItem
                icon={<ImageIcon className="h-4 w-4" />}
                label="الشعار واسم المنصة"
                active={pathname.startsWith(routes.dashboardBranding)}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.dashboardBranding)}
              />
              <StudioSidebarItem
                icon={<User className="h-4 w-4" />}
                label="حقول حساب الطالب"
                active={pathname.startsWith(routes.dashboardStudentFields)}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.dashboardStudentFields)}
              />
              <StudioSidebarItem
                icon={<Palette className="h-4 w-4" />}
                label="مظهر لوحة التحكم"
                active={pathname.startsWith("/teacher/settings/appearance")}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate("/teacher/settings/appearance")}
              />
              <StudioSidebarItem
                icon={<CreditCard className="h-4 w-4" />}
                label="بوابات الدفع"
                active={pathname.startsWith("/teacher/settings/payment-gateway")}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate("/teacher/settings/payment-gateway")}
              />
              {canManagePaymentGateway && (
                <StudioSidebarItem
                  icon={<ReceiptText className="h-4 w-4" />}
                  label="سجل المدفوعات"
                  active={pathname.startsWith(routes.dashboardPaymentHistory)}
                  collapsed={leftSidebarCollapsed}
                  onClick={() => handleNavigate(routes.dashboardPaymentHistory)}
                />
              )}
            
              <StudioSidebarItem
                icon={<MessageSquare className="h-4 w-4" />}
                label="إعدادات واتساب"
                active={pathname.startsWith("/teacher/settings/whatsapp")}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate("/teacher/settings/whatsapp")}
              />
              <StudioSidebarItem
                icon={<Mail className="h-4 w-4" />}
                label="إعدادات البريد الإلكتروني"
                active={pathname.startsWith("/teacher/settings/mail")}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate("/teacher/settings/mail")}
              />
              <StudioSidebarItem
                icon={<LogIn className="h-4 w-4" />}
                label="تسجيل الدخول بجوجل"
                active={pathname.startsWith(routes.dashboardGoogleAuthSettings)}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.dashboardGoogleAuthSettings)}
              />
</StudioSidebarSection>

            {/* Homepage management */}
            <StudioSidebarSection label={leftSidebarCollapsed ? undefined : "إدارة الصفحة الرئيسية"} collapsed={leftSidebarCollapsed}>
              <StudioSidebarItem
                icon={<Home className="h-4 w-4" />}
                label="إدارة الصفحة الرئيسية"
                active={pathname.startsWith("/teacher/homepage")}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.homepageNews)}
              />
              <StudioSidebarItem
                icon={<Megaphone className="h-4 w-4" />}
                label="شريط الأخبار"
                active={pathname === routes.homepageNews}
                collapsed={leftSidebarCollapsed}
                className="ps-7"
                onClick={() => handleNavigate(routes.homepageNews)}
              />
              <StudioSidebarItem
                icon={<User className="h-4 w-4" />}
                label="البطاقة التعريفية"
                active={pathname === routes.homepageHero}
                collapsed={leftSidebarCollapsed}
                className="ps-7"
                onClick={() => handleNavigate(routes.homepageHero)}
              />
              <StudioSidebarItem
                icon={<Award className="h-4 w-4" />}
                label="لماذا تختارنا؟"
                active={pathname === routes.homepageWhyChooseUs}
                collapsed={leftSidebarCollapsed}
                className="ps-7"
                onClick={() => handleNavigate(routes.homepageWhyChooseUs)}
              />
              {educationalStagesEnabled && (
              <StudioSidebarItem
                icon={<GraduationCap className="h-4 w-4" />}
                label="المستويات التعليمية"
                active={pathname === routes.homepageEducationalStages}
                collapsed={leftSidebarCollapsed}
                className="ps-7"
                onClick={() => handleNavigate(routes.homepageEducationalStages)}
              />
              )}
              <StudioSidebarItem
                icon={<MessagesSquare className="h-4 w-4" />}
                label="سكشن منتدى الطلاب"
                active={pathname === routes.homepageCommunity}
                collapsed={leftSidebarCollapsed}
                className="ps-7"
                onClick={() => handleNavigate(routes.homepageCommunity)}
              />
              <StudioSidebarItem
                icon={<Layout className="h-4 w-4" />}
                label="تصميم صفحة الكورسات"
                active={pathname === routes.homepageCoursesPage}
                collapsed={leftSidebarCollapsed}
                className="ps-7"
                onClick={() => handleNavigate(routes.homepageCoursesPage)}
              />
            </StudioSidebarSection>

            {/* Site pages (legal + footer) */}
            <StudioSidebarSection label={leftSidebarCollapsed ? undefined : "صفحات الموقع"} collapsed={leftSidebarCollapsed}>
              {servicesEnabled && <StudioSidebarItem icon={<BriefcaseBusiness className="h-4 w-4" />} label="إدارة الخدمات" active={pathname.startsWith(routes.dashboardServices)} collapsed={leftSidebarCollapsed} onClick={() => handleNavigate(routes.dashboardServices)} />}
              {projectsEnabled && canManageTenant && <StudioSidebarItem icon={<FolderKanban className="h-4 w-4" />} label="المشاريع" active={pathname.startsWith(routes.dashboardProjects)} collapsed={leftSidebarCollapsed} onClick={() => handleNavigate(routes.dashboardProjects)} />}
              {blogEnabled && (
                <StudioSidebarItem
                  icon={<Newspaper className="h-4 w-4" />}
                  label="المدونة"
                  active={pathname.startsWith(routes.dashboardBlog)}
                  collapsed={leftSidebarCollapsed}
                  onClick={() => handleNavigate(routes.dashboardBlog)}
                />
              )}
              {blogEnabled && (
                <PermissionSidebarItem permission="blog.view" fallbackPermission="tenant.manage"
                  icon={<Layout className="h-4 w-4" />}
                  label="تصميم صفحة المدونة"
                  active={pathname.startsWith(routes.dashboardBlogDesign)}
                  collapsed={leftSidebarCollapsed}
                  onClick={() => handleNavigate(routes.dashboardBlogDesign)}
                />
              )}
              <StudioSidebarItem
                icon={<Info className="h-4 w-4" />}
                label="صفحة من نحن"
                active={pathname.startsWith(routes.teacherAbout)}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.teacherAbout)}
              />
              <Suspense fallback={null}>
                <LegalPageItems
                  collapsed={leftSidebarCollapsed}
                  pathname={pathname}
                  onNavigate={handleNavigate}
                />
              </Suspense>
              <StudioSidebarItem
                icon={<PanelBottom className="h-4 w-4" />}
                label="محتوى الفوتر"
                active={pathname.startsWith(routes.teacherFooter)}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.teacherFooter)}
              />
              <StudioSidebarItem
                icon={<Compass className="h-4 w-4" />}
                label="صفحة من نحن"
                active={pathname.startsWith(routes.teacherAbout)}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.teacherAbout)}
              />
            </StudioSidebarSection>
              </>
            )}
          </div>
        </div>
    </aside>
  );
}
