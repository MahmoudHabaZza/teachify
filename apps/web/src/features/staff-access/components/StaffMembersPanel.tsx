"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Mail, MoreHorizontal, Pause, Pencil, Play, Plus, Search, ShieldCheck, Trash2, UserRound, UsersRound } from "lucide-react";
import type { StaffMember, StaffMemberPayload, StaffMembersResponse, StaffPermission, StaffRole } from "../api";
import { staffAccessApi } from "../api";
import { MemberEditorDrawer } from "./MemberEditorDrawer";
import { getStaffErrorMessage } from "./error-message";

interface StaffMembersPanelProps {
  response?: StaffMembersResponse;
  roles: StaffRole[];
  modules: Record<string, StaffPermission[]>;
  loading: boolean;
  loadError: unknown;
  canManageMembers: boolean;
  canAssignRoles: boolean;
  canManagePermissions: boolean;
  search: string;
  onSearchChange: (value: string) => void;
  statusFilter: string;
  onStatusFilterChange: (value: string) => void;
  page: number;
  onPageChange: (page: number) => void;
}

function displayStatus(status: string): { label: string; className: string } {
  if (status === "active") return { label: "نشط", className: "bg-emerald-500/10 text-emerald-700 ring-emerald-600/15 dark:text-emerald-300" };
  if (status === "suspended") return { label: "موقوف", className: "bg-rose-500/10 text-rose-700 ring-rose-600/15 dark:text-rose-300" };
  if (status === "pending") return { label: "بانتظار التفعيل", className: "bg-amber-500/10 text-amber-700 ring-amber-600/15 dark:text-amber-300" };
  return { label: "غير نشط", className: "bg-muted text-muted-foreground ring-border" };
}

function initials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("");
}

export function StaffMembersPanel({
  response,
  roles,
  modules,
  loading,
  loadError,
  canManageMembers,
  canAssignRoles,
  canManagePermissions,
  search,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  page,
  onPageChange,
}: StaffMembersPanelProps) {
  const queryClient = useQueryClient();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<StaffMember | null>(null);
  const saveMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string | null; payload: StaffMemberPayload }) => id
      ? staffAccessApi.updateMember(id, payload)
      : staffAccessApi.createMember(payload),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["staff-access", "members"] }),
        queryClient.invalidateQueries({ queryKey: ["staff-access", "roles"] }),
      ]);
    },
  });
  const statusMutation = useMutation({
    mutationFn: ({ member }: { member: StaffMember }) => staffAccessApi.updateMemberStatus(
      member.id,
      member.status === "active" ? "suspended" : "active",
    ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["staff-access", "members"] }),
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => staffAccessApi.deleteMember(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["staff-access", "members"] }),
  });

  const members = response?.members ?? [];
  const meta = response?.meta;
  const openCreate = () => {
    setEditingMember(null);
    setDrawerOpen(true);
  };
  const openEdit = (member: StaffMember) => {
    setEditingMember(member);
    setDrawerOpen(true);
  };
  const saveMember = async (payload: StaffMemberPayload) => {
    await saveMutation.mutateAsync({ id: editingMember?.id ?? null, payload });
    setDrawerOpen(false);
    setEditingMember(null);
  };
  const deleteMember = (member: StaffMember) => {
    if (!window.confirm(`هل تريد حذف حساب ${member.fullName}؟`)) return;
    deleteMutation.mutate(member.id);
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-4 rounded-3xl border border-border/70 bg-gradient-to-br from-card via-card to-primary/[0.035] p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary"><UsersRound className="h-5 w-5" /></span>
          <div>
            <h2 className="text-base font-bold">فريق العمل</h2>
            <p className="mt-1 text-sm text-muted-foreground">تابع حسابات الموظفين وأدوارهم وحالة وصولهم للوحة التحكم.</p>
          </div>
        </div>
        {canManageMembers && (
          <button type="button" onClick={openCreate} className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground shadow-sm transition hover:bg-primary/90">
            <Plus className="h-4 w-4" />إضافة موظف
          </button>
        )}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input value={search} onChange={(event) => onSearchChange(event.target.value)} placeholder="ابحث بالاسم أو البريد الإلكتروني" className="h-11 w-full rounded-xl border border-border bg-card ps-3 pe-10 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/10" />
        </label>
        <select value={statusFilter} onChange={(event) => onStatusFilterChange(event.target.value)} className="h-11 rounded-xl border border-border bg-card px-3 text-sm outline-none focus:border-primary">
          <option value="">كل الحالات</option>
          <option value="active">نشط</option>
          <option value="suspended">موقوف</option>
          <option value="inactive">غير نشط</option>
          <option value="pending">بانتظار التفعيل</option>
        </select>
      </div>

      {(saveMutation.isError || statusMutation.isError || deleteMutation.isError) && (
        <p role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {getStaffErrorMessage(saveMutation.error ?? statusMutation.error ?? deleteMutation.error, "تعذر تنفيذ العملية. راجع الصلاحيات وحاول مرة أخرى.")}
        </p>
      )}

      {loadError ? (
        <div className="rounded-2xl border border-destructive/20 bg-destructive/5 p-6 text-center text-sm text-destructive">
          {getStaffErrorMessage(loadError, "تعذر تحميل الموظفين. تأكد من صلاحية عرض المستخدمين.")}
        </div>
      ) : loading ? (
        <div className="rounded-2xl border border-border bg-card p-12 text-center text-sm text-muted-foreground">جارٍ تحميل فريق العمل…</div>
      ) : members.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-border bg-card px-6 py-14 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground"><UserRound className="h-6 w-6" /></span>
          <h3 className="mt-4 font-bold">لا يوجد موظفون مطابقون</h3>
          <p className="mt-1 text-sm text-muted-foreground">{search || statusFilter ? "جرّب تغيير البحث أو فلتر الحالة." : "ابدأ بإضافة موظف ومنحه الصلاحيات المناسبة."}</p>
          {canManageMembers && !search && !statusFilter && <button type="button" onClick={openCreate} className="mt-5 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground">إضافة أول موظف</button>}
        </div>
      ) : (
        <div className="overflow-hidden rounded-3xl border border-border/80 bg-card shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-muted/45 text-xs font-semibold text-muted-foreground">
                <tr>
                  <th className="px-5 py-3.5 text-start">الموظف</th>
                  <th className="px-4 py-3.5 text-start">الدور والصلاحيات</th>
                  <th className="px-4 py-3.5 text-start">الحالة</th>
                  <th className="px-4 py-3.5 text-start">كلمة المرور</th>
                  <th className="px-5 py-3.5 text-end">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {members.map((member) => {
                  const status = displayStatus(member.status);
                  return (
                    <tr key={member.id} className="transition hover:bg-muted/20">
                      <td className="px-5 py-4">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/15 to-cyan-500/10 text-sm font-bold text-primary">{initials(member.fullName) || "م"}</span>
                          <span className="min-w-0">
                            <span className="block truncate font-bold text-foreground">{member.fullName}</span>
                            <span className="mt-1 flex items-center gap-1.5 truncate text-xs text-muted-foreground"><Mail className="h-3 w-3" />{member.email}</span>
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex max-w-[330px] flex-wrap gap-1.5">
                          {member.roles.length ? member.roles.map((role) => <span key={role.id} className="rounded-lg border border-border bg-muted/40 px-2 py-1 text-[11px] font-semibold">{role.name}</span>) : <span className="text-xs text-muted-foreground">بدون دور</span>}
                          {member.direct_permission_slugs.length > 0 && <span className="rounded-lg bg-primary/10 px-2 py-1 text-[11px] font-semibold text-primary">+{member.direct_permission_slugs.length} مباشرة</span>}
                        </div>
                        <span className="mt-1.5 block text-[11px] text-muted-foreground">{member.permissions.length} صلاحية فعالة</span>
                      </td>
                      <td className="px-4 py-4"><span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${status.className}`}>{status.label}</span></td>
                      <td className="px-4 py-4">
                        {member.must_change_password
                          ? <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300"><ShieldCheck className="h-3.5 w-3.5" />بانتظار التغيير</span>
                          : <span className="text-xs text-muted-foreground">محدّثة</span>}
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex justify-end gap-1.5">
                          {canManageMembers && <button type="button" onClick={() => openEdit(member)} aria-label={`تعديل ${member.fullName}`} className="rounded-lg p-2 text-muted-foreground transition hover:bg-primary/10 hover:text-primary"><Pencil className="h-4 w-4" /></button>}
                          {canManageMembers && <button type="button" onClick={() => statusMutation.mutate({ member })} disabled={statusMutation.isPending} aria-label={member.status === "active" ? `إيقاف ${member.fullName}` : `تفعيل ${member.fullName}`} className="rounded-lg p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-40">{member.status === "active" ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</button>}
                          {canManageMembers && <button type="button" onClick={() => deleteMember(member)} disabled={deleteMutation.isPending} aria-label={`حذف ${member.fullName}`} className="rounded-lg p-2 text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"><Trash2 className="h-4 w-4" /></button>}
                          {!canManageMembers && <span className="inline-flex p-2 text-muted-foreground"><MoreHorizontal className="h-4 w-4" /></span>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {meta && meta.last_page > 1 && (
            <footer className="flex items-center justify-between border-t border-border px-5 py-3 text-xs text-muted-foreground">
              <span>صفحة {meta.current_page} من {meta.last_page} · {meta.total} موظف</span>
              <div className="flex gap-2">
                <button type="button" onClick={() => onPageChange(Math.max(1, page - 1))} disabled={page <= 1} className="rounded-lg border border-border px-3 py-1.5 font-semibold disabled:opacity-40">السابق</button>
                <button type="button" onClick={() => onPageChange(Math.min(meta.last_page, page + 1))} disabled={page >= meta.last_page} className="rounded-lg border border-border px-3 py-1.5 font-semibold disabled:opacity-40">التالي</button>
              </div>
            </footer>
          )}
        </div>
      )}

      <MemberEditorDrawer
        open={drawerOpen}
        member={editingMember}
        roles={roles}
        modules={modules}
        canAssignRoles={canAssignRoles}
        canManagePermissions={canManagePermissions}
        saving={saveMutation.isPending}
        error={saveMutation.isError ? getStaffErrorMessage(saveMutation.error, "تعذر حفظ الموظف.") : null}
        onClose={() => setDrawerOpen(false)}
        onSave={saveMember}
      />
    </section>
  );
}