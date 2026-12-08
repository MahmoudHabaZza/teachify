"use client";

import { useRouter } from "next/navigation";
import { GraduationCap, Search } from "lucide-react";
import { StudioDropdown } from "@/components/studio/overlays/StudioDropdown";
import { useLogout } from "@/hooks/useAuthMutations";

/** Tenant-admin user menu used by the shared workspace header. */
export function TenantHeaderUserMenu() {
  const router = useRouter();
  const logout = useLogout();

  return (
    <StudioDropdown
      trigger={
        <button
          className="flex h-9 w-9 items-center justify-center rounded-full bg-studio-navbar-contrast text-studio-navbar text-sm font-semibold transition-all"
          aria-label="القائمة الشخصية"
        >
          <span aria-hidden="true">U</span>
        </button>
      }
      onSelect={(item) => {
        if (item.value === "profile") {
          router.push("/teacher/profile");
        } else if (item.value === "settings") {
          router.push("/teacher/settings");
        } else if (item.value === "dashboard") {
          router.push("/student/dashboard");
        } else if (item.value === "logout") {
          logout.mutate();
        }
      }}
      items={[
        { value: "profile", label: "الملف الشخصي", icon: <Search className="h-4 w-4" /> },
        { value: "settings", label: "الإعدادات", icon: <Search className="h-4 w-4" /> },
        { separator: true },
        { value: "dashboard", label: "لوحة التحكم", icon: <GraduationCap className="h-4 w-4" /> },
        { separator: true },
        { value: "logout", label: "تسجيل الخروج", danger: true, icon: <Search className="h-4 w-4" /> },
      ]}
      align="end"
    />
  );
}
