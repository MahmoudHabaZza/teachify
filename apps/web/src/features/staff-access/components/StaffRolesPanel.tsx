"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Pencil, Plus, Shield, Sparkles, Trash2, UsersRound } from "lucide-react";
import type { StaffPermission, StaffRole, StaffRolePayload } from "../api";
import { staffAccessApi } from "../api";
import { permissionLabel, permissionModuleLabel } from "../permission-labels";
import { getStaffErrorMessage } from "./error-message";
import { RoleEditorDrawer } from "./RoleEditorDrawer";

interface StaffRolesPanelProps {
  roles: StaffRole[];
  modules: Record<string, StaffPermission[]>;
  loading: boolean;
  loadError: unknown;
  canManageRoles: boolean;
}

export function StaffRolesPanel({ roles, modules, loading, loadError, canManageRoles }: StaffRolesPanelProps) {
  const queryClient = useQueryClient();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<StaffRole | null>(null);
  const saveMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string | null; payload: StaffRolePayload }) => id
      ? staffAccessApi.updateRole(id, payload)
      : staffAccessApi.createRole(payload),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["staff-access", "roles"] }),
        queryClient.invalidateQueries({ queryKey: ["staff-access", "members"] }),
      ]);
    },
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => staffAccessApi.deleteRole(id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["staff-access", "roles"] }),
        queryClient.invalidateQueries({ queryKey: ["staff-access", "members"] }),
      ]);
    },
  });

  const openCreate = () => {
    setEditingRole(null);
    setEditorOpen(true);
  };
  const openEdit = (role: StaffRole) => {
    setEditingRole(role);
    setEditorOpen(true);
  };
  const saveRole = async (payload: StaffRolePayload) => {
    await saveMutation.mutateAsync({ id: editingRole?.id ?? null, payload });
    setEditorOpen(false);
    setEditingRole(null);
  };
  const deleteRole = (role: StaffRole) => {
    if (role.members_count > 0) return;
    if (!window.confirm(`هل تريد حذف دور «${role.name}»؟`)) return;
    deleteMutation.mutate(role.id);
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-4 rounded-3xl border border-violet-500/15 bg-gradient-to-br from-card via-card to-violet-500/[0.045] p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-violet-500/10 text-violet-600"><Shield className="h-5 w-5" /></span>
          <div>
            <h2 className="text-base font-bold">الأدوار والصلاحيات</h2>
            <p className="mt-1 text-sm text-muted-foreground">أنشئ مجموعات صلاحيات قابلة لإعادة الاستخدام، وراجع أثر كل دور قبل إسناده.</p>
          </div>
        </div>
        {canManageRoles && (
          <button type="button" onClick={openCreate} className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-violet-700">
            <Plus className="h-4 w-4" />إنشاء دور
          </button>
        )}
      </div>

      {(saveMutation.isError || deleteMutation.isError) && (
        <p role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {getStaffErrorMessage(saveMutation.error ?? deleteMutation.error, "تعذر حفظ الدور أو حذفه.")}
        </p>
      )}

      {loadError ? (
        <div className="rounded-2xl border border-destructive/20 bg-destructive/5 p-6 text-center text-sm text-destructive">
          {getStaffErrorMessage(loadError, "تعذر تحميل الأدوار.")}
        </div>
      ) : loading ? (
        <div className="rounded-2xl border border-border bg-card p-12 text-center text-sm text-muted-foreground">جارٍ تحميل الأدوار…</div>
      ) : roles.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-border bg-card px-6 py-14 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-500/10 text-violet-600"><Sparkles className="h-6 w-6" /></span>
          <h3 className="mt-4 font-bold">ابدأ ببناء أول دور للفريق</h3>
          <p className="mt-1 text-sm text-muted-foreground">اختر صلاحيات العرض والإجراءات التي يحتاجها الموظف، ثم أعد استخدام الدور لأكثر من شخص.</p>
          {canManageRoles && <button type="button" onClick={openCreate} className="mt-5 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-bold text-white">إنشاء دور مخصص</button>}
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {roles.map((role) => {
            const groupedModules = [...new Set(role.permissions.map((permission) => permission.slug.split(".")[0] ?? ""))];
            return (
              <article key={role.id} className="group overflow-hidden rounded-3xl border border-border/80 bg-card shadow-sm transition hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-md">
                <div className="p-5 sm:p-6">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Shield className="h-5 w-5" /></span>
                      <div className="min-w-0">
                        <h3 className="truncate text-base font-bold">{role.name}</h3>
                        <p className="mt-1 text-xs text-muted-foreground">{role.slug}</p>
                      </div>
                    </div>
                    {canManageRoles && (
                      <div className="flex shrink-0 gap-1">
                        <button type="button" onClick={() => openEdit(role)} aria-label={`تعديل دور ${role.name}`} className="rounded-lg p-2 text-muted-foreground transition hover:bg-primary/10 hover:text-primary"><Pencil className="h-4 w-4" /></button>
                        <button type="button" onClick={() => deleteRole(role)} disabled={role.members_count > 0 || deleteMutation.isPending} title={role.members_count > 0 ? "أزل الدور عن الموظفين قبل الحذف" : "حذف الدور"} aria-label={`حذف دور ${role.name}`} className="rounded-lg p-2 text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-35"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    )}
                  </div>

                  <div className="mt-5 flex flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary"><Check className="h-3 w-3" />{role.permissions.length} صلاحية</span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold text-muted-foreground"><UsersRound className="h-3 w-3" />{role.members_count} موظف</span>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {groupedModules.length ? groupedModules.map((module) => <span key={module} className="rounded-lg border border-border/80 bg-muted/25 px-2.5 py-1 text-[11px] text-muted-foreground">{permissionModuleLabel(`${module}.view`)}</span>) : <span className="text-xs text-muted-foreground">لا توجد صلاحيات مسندة بعد.</span>}
                  </div>

                  {role.permissions.length > 0 && (
                    <details className="mt-4 border-t border-border/70 pt-3">
                      <summary className="cursor-pointer text-xs font-semibold text-primary">عرض التفاصيل ({role.permissions.length})</summary>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {role.permissions.map((permission) => <span key={permission.slug} className="rounded-lg bg-muted/60 px-2 py-1 text-[10px] text-muted-foreground">{permissionLabel(permission.slug)}</span>)}
                      </div>
                    </details>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <RoleEditorDrawer
        open={editorOpen}
        role={editingRole}
        modules={modules}
        saving={saveMutation.isPending}
        error={saveMutation.isError ? getStaffErrorMessage(saveMutation.error, "تعذر حفظ الدور.") : null}
        onClose={() => setEditorOpen(false)}
        onSave={saveRole}
      />
    </section>
  );
}