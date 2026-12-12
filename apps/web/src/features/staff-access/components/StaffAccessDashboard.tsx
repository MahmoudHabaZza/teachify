"use client";

import { useDeferredValue, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { KeyRound, ShieldCheck, UserRound, UsersRound } from "lucide-react";
import { AppPage, AppPageHeader, AppTabs, AppTabsContent, AppTabsList, AppTabsTrigger } from "@/components/ui";
import { useCan } from "@/hooks/useCan";
import { staffAccessApi } from "../api";
import { StaffMembersPanel } from "./StaffMembersPanel";
import { StaffRolesPanel } from "./StaffRolesPanel";

function MetricCard({ title, value, note, icon: Icon, tone }: {
  title: string;
  value: number;
  note: string;
  icon: typeof UsersRound;
  tone: "blue" | "green" | "violet";
}) {
  const tones = {
    blue: "bg-sky-500/10 text-sky-600",
    green: "bg-emerald-500/10 text-emerald-600",
    violet: "bg-violet-500/10 text-violet-600",
  };

  return (
    <article className="rounded-2xl border border-border/70 bg-card p-4 shadow-sm sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${tones[tone]}`}><Icon className="h-5 w-5" /></span>
        <span className="text-2xl font-black tracking-tight">{value}</span>
      </div>
      <h2 className="mt-4 text-sm font-bold">{title}</h2>
      <p className="mt-1 text-xs text-muted-foreground">{note}</p>
    </article>
  );
}

export function StaffAccessDashboard() {
  const [tab, setTab] = useState("members");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const deferredSearch = useDeferredValue(search);
  const canManageMembers = useCan("users.manage");
  const canViewRoles = useCan("roles.view");
  const canAssignRoles = useCan("roles.assign") && canViewRoles;
  const canManagePermissions = useCan("permissions.manage");
  const canManageRoles = canAssignRoles && canManagePermissions;

  const membersQuery = useQuery({
    queryKey: ["staff-access", "members", deferredSearch, statusFilter, page],
    queryFn: () => staffAccessApi.members({
      search: deferredSearch || undefined,
      status: statusFilter || undefined,
      page,
      per_page: 50,
    }),
  });
  const rolesQuery = useQuery({
    queryKey: ["staff-access", "roles"],
    queryFn: staffAccessApi.roles,
    enabled: canViewRoles,
  });
  const catalogQuery = useQuery({
    queryKey: ["staff-access", "catalog"],
    queryFn: staffAccessApi.catalog,
    enabled: canManagePermissions,
  });

  const membersStats = membersQuery.data?.stats;
  const rolesCount = rolesQuery.data?.length ?? 0;
  const permissionsCount = Object.values(catalogQuery.data ?? {}).reduce((count, items) => count + items.length, 0);

  return (
    <AppPage maxWidth="xl">
      <AppPageHeader
        title="الموظفون والأدوار"
        description="أنشئ فريقك، وحدد صلاحيات كل موظف بدقة، وأعد استخدام الأدوار في لوحة تحكمك."
      />

      <div className="mb-6 overflow-hidden rounded-3xl border border-primary/15 bg-gradient-to-l from-primary/[0.09] via-card to-cyan-500/[0.035] p-5 sm:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/15 bg-background/70 px-3 py-1 text-[11px] font-semibold text-primary"><ShieldCheck className="h-3.5 w-3.5" />تحكم واضح وآمن في الوصول</span>
            <h2 className="mt-3 text-xl font-black tracking-tight sm:text-2xl">كل موظف يرى ما يحتاجه فقط</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">اجمع صلاحيات من المنصة الفعلية في أدوار قابلة لإعادة الاستخدام، أو أضف صلاحيات مباشرة لموظف بعينه.</p>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:min-w-[390px]">
            <MetricCard title="الموظفون" value={membersStats?.total ?? 0} note={`${membersStats?.active ?? 0} نشط`} icon={UsersRound} tone="blue" />
            <MetricCard title="الأدوار" value={rolesCount} note="مجموعات قابلة لإعادة الاستخدام" icon={UserRound} tone="violet" />
            <MetricCard title="الصلاحيات" value={permissionsCount} note="من كتالوج المنصة" icon={KeyRound} tone="green" />
          </div>
        </div>
      </div>

      <AppTabs value={tab} onValueChange={setTab}>
        <AppTabsList className="mb-5 inline-flex rounded-2xl border border-border bg-muted/45 p-1">
          <AppTabsTrigger value="members" className="rounded-xl px-4 py-2.5 text-sm">الموظفون</AppTabsTrigger>
          {canViewRoles && <AppTabsTrigger value="roles" className="rounded-xl px-4 py-2.5 text-sm">الأدوار والصلاحيات</AppTabsTrigger>}
        </AppTabsList>
        <AppTabsContent value="members" className="mt-0">
          <StaffMembersPanel
            response={membersQuery.data}
            roles={rolesQuery.data ?? []}
            modules={catalogQuery.data ?? {}}
            loading={membersQuery.isLoading}
            loadError={membersQuery.error}
            canManageMembers={canManageMembers}
            canAssignRoles={canAssignRoles}
            canManagePermissions={canManagePermissions}
            search={search}
            onSearchChange={(value) => { setSearch(value); setPage(1); }}
            statusFilter={statusFilter}
            onStatusFilterChange={(value) => { setStatusFilter(value); setPage(1); }}
            page={page}
            onPageChange={setPage}
          />
        </AppTabsContent>
        {canViewRoles && (
          <AppTabsContent value="roles" className="mt-0">
            <StaffRolesPanel
              roles={rolesQuery.data ?? []}
              modules={catalogQuery.data ?? {}}
              loading={rolesQuery.isLoading || (canManagePermissions && catalogQuery.isLoading)}
              loadError={rolesQuery.error ?? (canManagePermissions ? catalogQuery.error : null)}
              canManageRoles={canManageRoles}
            />
          </AppTabsContent>
        )}
      </AppTabs>
    </AppPage>
  );
}