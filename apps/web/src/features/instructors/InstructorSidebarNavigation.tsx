"use client";

import {
  BookOpen, ClipboardCheck, ClipboardList, FileBadge, GraduationCap,
  ImageIcon, LayoutDashboard, Newspaper, UserRound, Video,
} from "lucide-react";
import { StudioSidebarItem } from "@/components/studio/navigation/StudioSidebarItem";
import { StudioSidebarSection } from "@/components/studio/navigation/StudioSidebarSection";

const items = [
  { href: "/instructor", label: "لوحة المدرّب", icon: LayoutDashboard, exact: true },
  { href: "/instructor/courses", label: "الدورات", icon: BookOpen },
  { href: "/instructor/students", label: "الطلاب", icon: GraduationCap },
  { href: "/instructor/exams", label: "الاختبارات", icon: ClipboardList },
  { href: "/instructor/grading", label: "التصحيح", icon: ClipboardCheck },
  { href: "/instructor/video-library", label: "مكتبة الفيديوهات", icon: Video },
  { href: "/instructor/media-library", label: "مكتبة الوسائط", icon: ImageIcon },
  { href: "/instructor/certificates", label: "الشهادات", icon: FileBadge },
  { href: "/instructor/blog", label: "المدونة", icon: Newspaper },
  { href: "/instructor/profile", label: "الملف الشخصي", icon: UserRound },
] as const;

export function InstructorSidebarNavigation({
  collapsed,
  pathname,
  onNavigate,
}: {
  collapsed: boolean;
  pathname: string;
  onNavigate: (href: string) => void;
}) {
  return (
    <StudioSidebarSection label={collapsed ? undefined : "مساحة المدرّب"} collapsed={collapsed}>
      {items.map((item) => (
        <StudioSidebarItem
          key={item.href}
          icon={<item.icon className="h-4 w-4" />}
          label={item.label}
          active={"exact" in item && item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`)}
          collapsed={collapsed}
          onClick={() => onNavigate(item.href)}
        />
      ))}
    </StudioSidebarSection>
  );
}
