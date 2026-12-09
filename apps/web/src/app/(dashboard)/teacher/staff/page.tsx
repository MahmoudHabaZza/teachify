import { AppPage, AppPageHeader } from "@/components/ui";
import { PermissionGuard } from "@/components/ui/PermissionGuard";
import { StaffAccessDashboard } from "@/features/staff-access/components/StaffAccessDashboard";

export default function StaffPage() {
  return (
    <PermissionGuard
      permission="users.view"
      fallback={(
        <AppPage maxWidth="xl">
          <AppPageHeader title="الموظفون والأدوار" description="لا تملك صلاحية عرض بيانات الموظفين." />
        </AppPage>
      )}
    >
      <StaffAccessDashboard />
    </PermissionGuard>
  );
}
