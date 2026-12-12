"use client";

import {
  Award,
  BookOpen,
  ClipboardCheck,
  GraduationCap,
  Images,
  LayoutDashboard,
  Newspaper,
  User,
  Users,
  Video,
} from "lucide-react";
import { StudioSidebarItem } from "@/components/studio/navigation/StudioSidebarItem";
import { StudioSidebarSection } from "@/components/studio/navigation/StudioSidebarSection";
import { useTenantContext } from "@/providers/TenantProvider";

interface InstructorSidebarNavigationProps {
  collapsed: boolean;
  pathname: string;
  onNavigate: (href: string) => void;
}

function isActive(href: string, pathname: string): boolean {
  if (href === "/instructor") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Instructor links rendered inside the shared TenantDashboard workspace shell. */
export function InstructorSidebarNavigation({
  collapsed,
  pathname,
  onNavigate,
}: InstructorSidebarNavigationProps) {
  const { activeTenant } = useTenantContext();
  const blogEnabled = activeTenant?.feature_flags?.has_blog === true;

  const navigation = [
    { href: "/instructor", label: "نظرة عامة", icon: LayoutDashboard },
    { href: "/instructor/courses", label: "الدورات", icon: BookOpen },
    { href: "/instructor/video-library", label: "مكتبة الفيديوهات", icon: Video },
    { href: "/instructor/media-library", label: "مكتبة الوسائط", icon: Images },
    { href: "/instructor/students", label: "الطلاب", icon: Users },
    { href: "/instructor/certificates", label: "الشهادات", icon: Award },
    { href: "/instructor/exams", label: "مكتبة الاختبارات", icon: GraduationCap },
    { href: "/instructor/grading", label: "تصحيح الإجابات", icon: ClipboardCheck },
    ...(blogEnabled
      ? [{ href: "/instructor/blog", label: "المدونة", icon: Newspaper }]
      : []),
    { href: "/instructor/profile", label: "الملف الشخصي", icon: User },
  ];

  return (
    <>
      <StudioSidebarSection
        label={collapsed ? undefined : "مساحة المدرّب"}
        collapsed={collapsed}
      >
        {navigation.map(({ href, label, icon: Icon }) => (
          <StudioSidebarItem
            key={href}
            icon={<Icon className="h-4 w-4" aria-hidden="true" />}
            label={label}
            active={isActive(href, pathname)}
            collapsed={collapsed}
            onClick={() => onNavigate(href)}
          />
        ))}
      </StudioSidebarSection>

      {!collapsed && (
        <div className="mx-3 mt-4 rounded-xl border border-studio-border bg-studio-bg p-3 text-xs leading-5 text-studio-fg-muted">
          تعرض هذه اللوحة الدورات والطلاب والملفات المرتبطة بحسابك فقط.
        </div>
      )}
    </>
  );
}
