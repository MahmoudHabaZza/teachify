"use client";

import { useRouter } from "next/navigation";
import { GraduationCap, LogOut, User } from "lucide-react";
import { StudioDropdown, type StudioDropdownItem } from "@/components/studio/overlays/StudioDropdown";
import { getTeacherAvatar } from "@/lib/teacher-avatar";
import { useInstructorAuth } from "./InstructorAuthProvider";

/** Instructor variant of the shared workspace header user menu. */
export function InstructorHeaderUserMenu() {
  const router = useRouter();
  const { user, logout } = useInstructorAuth();

  const handleSelect = (item: StudioDropdownItem) => {
    if (item.value === "profile") router.push("/instructor/profile");
    if (item.value === "dashboard") router.push("/instructor");
    if (item.value === "logout") void logout();
  };

  return (
    <StudioDropdown
      trigger={
        <button
          className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-studio-navbar-contrast text-studio-navbar text-sm font-semibold transition-all"
          aria-label="القائمة الشخصية"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={getTeacherAvatar(user?.avatar, user?.gender)}
            alt=""
            className="h-9 w-9 object-cover"
          />
        </button>
      }
      onSelect={handleSelect}
      items={[
        { value: "profile", label: "الملف الشخصي", icon: <User className="h-4 w-4" /> },
        { value: "dashboard", label: "لوحة التحكم", icon: <GraduationCap className="h-4 w-4" /> },
        { separator: true },
        { value: "logout", label: "تسجيل الخروج", danger: true, icon: <LogOut className="h-4 w-4" /> },
      ]}
      align="end"
    />
  );
}
