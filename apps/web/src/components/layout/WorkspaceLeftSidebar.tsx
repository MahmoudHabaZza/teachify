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
  Info,
  Mail,
  LogIn,
  SlidersHorizontal,
} from "lucide-react";
import { StudioButton } from "@/components/studio/primitives/StudioButton";
import { StudioSidebarSection } from "@/components/studio/navigation/StudioSidebarSection";
import { StudioSidebarItem } from "@/components/studio/navigation/StudioSidebarItem";
import { useWorkspaceStore } from "@/stores/workspace.store";
import { routes } from "@/constants/routes";
import { cn } from "@/lib/cn";
import { useCan } from "@/hooks/useCan";
import { useTenantContext } from "@/providers/TenantProvider";
import { useTickerSettings } from "@/features/homepage/news/hooks";

const COLLAPSED_WIDTH = 68;
const MIN_WIDTH = 220;
const MAX_WIDTH = 400;

function PermissionSidebarItem({ permission, fallbackPermission, ...props }: ComponentProps<typeof StudioSidebarItem> & { permission: string; fallbackPermission?: string }) {
  const allowedByPermission = useCan(permission);
  const allowedByFallback = useCan(fallbackPermission ?? "__unavailable_permission__");
  const allowed = allowedByPermission || allowedByFallback;
  return allowed ? <StudioSidebarItem {...props} /> : null;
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
  const { activeTenant } = useTenantContext();
  const { data: homepageNewsSettings } = useTickerSettings();
  const homepageBarLabel = homepageNewsSettings?.layout === "topbar" ? "شريط التواصل" : "شريط الأخبار";
  const instructorsEnabled = activeTenant?.feature_flags?.has_instructors === true;
  const blogEnabled = activeTenant?.feature_flags?.has_blog === true;
  const canManageEducationFeatures = useCan("education_features.manage");
  const canManagePaymentGateway = useCan("payment-gateway.manage");
  const canManageTenant = useCan("tenant.manage");
  const canSeeStaffManagement = useCan("users.view");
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
            {/* Workspace Switcher */}
            <StudioSidebarSection label={leftSidebarCollapsed ? undefined : "التبديل"} collapsed={leftSidebarCollapsed}>
              <PermissionSidebarItem permission="courses.view"
                icon={<Layout className="h-4 w-4" />}
                label="مساحة العمل"
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.tenantDashboard)}
              />
            </StudioSidebarSection>

            {/* Navigation */}
            <StudioSidebarSection label={leftSidebarCollapsed ? undefined : "التنقل"} collapsed={leftSidebarCollapsed}>
              <PermissionSidebarItem permission="tenant.manage"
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
              {canManageTenant && (
                <StudioSidebarItem
                  icon={<ReceiptText className="h-4 w-4" />}
                  label="الفوترة والاستخدام"
                  active={pathname.startsWith(routes.dashboardBilling)}
                  collapsed={leftSidebarCollapsed}
                  onClick={() => handleNavigate(routes.dashboardBilling)}
                />
              )}
              {canSeeStaffManagement && (
                <StudioSidebarItem
                  icon={<UsersRound className="h-4 w-4" />}
                  label="الموظفون والأدوار"
                  active={pathname.startsWith(routes.dashboardStaff)}
                  collapsed={leftSidebarCollapsed}
                  onClick={() => handleNavigate(routes.dashboardStaff)}
                />
              )}
            </StudioSidebarSection>

            {/* Pinned area */}
            {canManageTenant && (
              <StudioSidebarSection label={leftSidebarCollapsed ? undefined : "المثبت"} collapsed={leftSidebarCollapsed}>
                <StudioSidebarItem
                  icon={<Pin className="h-4 w-4" />}
                  label="مساحة مثبتة"
                  collapsed={leftSidebarCollapsed}
                />
              </StudioSidebarSection>
            )}

            {/* Favorites placeholder */}
            {canManageTenant && (
              <StudioSidebarSection label={leftSidebarCollapsed ? undefined : "المفضلة"} collapsed={leftSidebarCollapsed}>
                <StudioSidebarItem
                  icon={<Star className="h-4 w-4" />}
                  label="سيتم إضافة المفضلة"
                  collapsed={leftSidebarCollapsed}
                />
              </StudioSidebarSection>
            )}

            {/* Settings */}
            <StudioSidebarSection label={leftSidebarCollapsed ? undefined : "الإعدادات"} collapsed={leftSidebarCollapsed}>
              {canManageEducationFeatures && (
                <StudioSidebarItem
                  icon={<SlidersHorizontal className="h-4 w-4" />}
                  label="ميزات المنصة"
                  active={pathname.startsWith(routes.dashboardEducationFeatures)}
                  collapsed={leftSidebarCollapsed}
                  onClick={() => handleNavigate(routes.dashboardEducationFeatures)}
                />
              )}
              <PermissionSidebarItem permission="seo.manage_settings"
                icon={<Search className="h-4 w-4" />}
                label="إعدادات SEO"
                active={pathname.startsWith(routes.seoSettings)}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.seoSettings)}
              />
              <PermissionSidebarItem permission="tenant.manage"
                icon={<Globe className="h-4 w-4" />}
                label="إعدادات الموقع"
                active={pathname.startsWith(routes.dashboardSiteSettings)}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.dashboardSiteSettings)}
              />
              <PermissionSidebarItem permission="tenant.manage"
                icon={<ImageIcon className="h-4 w-4" />}
                label="الشعار واسم المنصة"
                active={pathname.startsWith(routes.dashboardBranding)}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.dashboardBranding)}
              />
              <PermissionSidebarItem permission="tenant.manage"
                icon={<User className="h-4 w-4" />}
                label="حقول حساب الطالب"
                active={pathname.startsWith(routes.dashboardStudentFields)}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.dashboardStudentFields)}
              />
              <PermissionSidebarItem permission="tenant.manage"
                icon={<Palette className="h-4 w-4" />}
                label="مظهر لوحة التحكم"
                active={pathname.startsWith("/teacher/settings/appearance")}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate("/teacher/settings/appearance")}
              />
              <PermissionSidebarItem permission="payment-gateway.manage"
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
            
              <PermissionSidebarItem permission="tenant.manage"
                icon={<MessageSquare className="h-4 w-4" />}
                label="إعدادات واتساب"
                active={pathname.startsWith("/teacher/settings/whatsapp")}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate("/teacher/settings/whatsapp")}
              />
              <PermissionSidebarItem permission="tenant.manage"
                icon={<Mail className="h-4 w-4" />}
                label="إعدادات البريد الإلكتروني"
                active={pathname.startsWith("/teacher/settings/mail")}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate("/teacher/settings/mail")}
              />
              <PermissionSidebarItem permission="tenant.manage"
                icon={<LogIn className="h-4 w-4" />}
                label="تسجيل الدخول بجوجل"
                active={pathname.startsWith(routes.dashboardGoogleAuthSettings)}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.dashboardGoogleAuthSettings)}
              />
</StudioSidebarSection>

            {/* Homepage management */}
            <StudioSidebarSection label={leftSidebarCollapsed ? undefined : "إدارة الصفحة الرئيسية"} collapsed={leftSidebarCollapsed}>
              <PermissionSidebarItem permission="tenant.manage"
                icon={<Home className="h-4 w-4" />}
                label="إدارة الصفحة الرئيسية"
                active={pathname.startsWith("/teacher/homepage")}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.homepageNews)}
              />
              <PermissionSidebarItem permission="news.manage"
                icon={<Megaphone className="h-4 w-4" />}
                label={homepageBarLabel}
                active={pathname === routes.homepageNews}
                collapsed={leftSidebarCollapsed}
                className="ps-7"
                onClick={() => handleNavigate(routes.homepageNews)}
              />
              <PermissionSidebarItem permission="tenant.manage"
                icon={<User className="h-4 w-4" />}
                label="البطاقة التعريفية"
                active={pathname === routes.homepageHero}
                collapsed={leftSidebarCollapsed}
                className="ps-7"
                onClick={() => handleNavigate(routes.homepageHero)}
              />
              <PermissionSidebarItem permission="tenant.manage"
                icon={<Award className="h-4 w-4" />}
                label="لماذا تختارنا؟"
                active={pathname === routes.homepageWhyChooseUs}
                collapsed={leftSidebarCollapsed}
                className="ps-7"
                onClick={() => handleNavigate(routes.homepageWhyChooseUs)}
              />
              <PermissionSidebarItem permission="stages.manage"
                icon={<GraduationCap className="h-4 w-4" />}
                label="المستويات التعليمية"
                active={pathname === routes.homepageEducationalStages}
                collapsed={leftSidebarCollapsed}
                className="ps-7"
                onClick={() => handleNavigate(routes.homepageEducationalStages)}
              />
              <PermissionSidebarItem permission="tenant.manage"
                icon={<MessagesSquare className="h-4 w-4" />}
                label="سكشن منتدى الطلاب"
                active={pathname === routes.homepageCommunity}
                collapsed={leftSidebarCollapsed}
                className="ps-7"
                onClick={() => handleNavigate(routes.homepageCommunity)}
              />
              <PermissionSidebarItem permission="courses.manage_settings"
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
              <PermissionSidebarItem permission="services.view" fallbackPermission="tenant.manage" icon={<BriefcaseBusiness className="h-4 w-4" />} label="إدارة الخدمات" active={pathname.startsWith(routes.dashboardServices)} collapsed={leftSidebarCollapsed} onClick={() => handleNavigate(routes.dashboardServices)} />
              {blogEnabled && (
                <PermissionSidebarItem permission="blog.view" fallbackPermission="tenant.manage"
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
              <PermissionSidebarItem permission="tenant.manage"
                icon={<Info className="h-4 w-4" />}
                label="صفحة من نحن"
                active={pathname.startsWith(routes.teacherAbout)}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.teacherAbout)}
              />
              {canManageTenant && <Suspense fallback={null}>
                <LegalPageItems
                  collapsed={leftSidebarCollapsed}
                  pathname={pathname}
                  onNavigate={handleNavigate}
                />
              </Suspense>}
              <PermissionSidebarItem permission="tenant.manage"
                icon={<PanelBottom className="h-4 w-4" />}
                label="محتوى الفوتر"
                active={pathname.startsWith(routes.teacherFooter)}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.teacherFooter)}
              />
              <PermissionSidebarItem permission="tenant.manage"
                icon={<Compass className="h-4 w-4" />}
                label="صفحة من نحن"
                active={pathname.startsWith(routes.teacherAbout)}
                collapsed={leftSidebarCollapsed}
                onClick={() => handleNavigate(routes.teacherAbout)}
              />
            </StudioSidebarSection>
          </div>
        </div>
    </aside>
  );
}
