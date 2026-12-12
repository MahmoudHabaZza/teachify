"use client";

import { usePathname } from "next/navigation";
import { InstructorAuthProvider } from "@/features/instructors/InstructorAuthProvider";
import { TenantDashboardLayout } from "@/components/layout/TenantDashboardLayout";
import { UploadManager } from "@/features/media-library/upload-manager";

export default function InstructorLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAuthPage = pathname === "/instructor/login" || pathname === "/instructor/change-password";

  return (
    <InstructorAuthProvider>
      {/* Same workspace shell as the tenant admin panel; the header/sidebar
          switch to instructor links and instructor auth when on /instructor. */}
      <div className="tenant-theme min-h-screen bg-studio-bg text-studio-fg" dir="rtl">
        {isAuthPage ? (
          children
        ) : (
          <TenantDashboardLayout>
            {children}
          </TenantDashboardLayout>
        )}
        {/* The upload overlay must live inside .tenant-theme so it inherits
            the saved brand colors. */}
        {!isAuthPage && <UploadManager />}
      </div>
    </InstructorAuthProvider>
  );
}
