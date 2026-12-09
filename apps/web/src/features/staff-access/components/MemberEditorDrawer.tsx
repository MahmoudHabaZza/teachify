"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowDownLeft, Eye, KeyRound, LockKeyhole, Mail, Phone, ShieldCheck, UserRound, X } from "lucide-react";
import type { StaffMember, StaffMemberPayload, StaffRole } from "../api";
import { PermissionMatrix } from "./PermissionMatrix";
import type { StaffPermission } from "../api";
import { permissionLabel } from "../permission-labels";

interface MemberEditorDrawerProps {
  open: boolean;
  member: StaffMember | null;
  roles: StaffRole[];
  modules: Record<string, StaffPermission[]>;
  canAssignRoles: boolean;
  canManagePermissions: boolean;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (payload: StaffMemberPayload) => Promise<void>;
}

const inputClass = "h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none transition placeholder:text-muted-foreground/60 focus:border-primary focus:ring-2 focus:ring-primary/10";

export function MemberEditorDrawer({
  open,
  member,
  roles,
  modules,
  canAssignRoles,
  canManagePermissions,
  saving,
  error,
  onClose,
  onSave,
}: MemberEditorDrawerProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [department, setDepartment] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [directPermissions, setDirectPermissions] = useState<string[]>([]);
  const [mustChangePassword, setMustChangePassword] = useState(true);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(member?.fullName ?? "");
    setEmail(member?.email ?? "");
    setPassword("");
    setPhone(member?.phone ?? "");
    setDepartment(member?.department ?? "");
    setJobTitle(member?.jobTitle ?? "");
    setRoleIds(member?.roles.map((role) => role.id) ?? []);
    setDirectPermissions(member?.direct_permission_slugs ?? []);
    setMustChangePassword(member?.must_change_password ?? true);
    setLocalError(null);
  }, [open, member?.id]);

  const previewPermissions = useMemo(() => {
    const assignedRolePermissions = roles
      .filter((role) => roleIds.includes(role.id))
      .flatMap((role) => role.permissions.map((permission) => permission.slug));
    return [...new Set([...assignedRolePermissions, ...directPermissions])];
  }, [directPermissions, roleIds, roles]);

  const visibleSections = useMemo(() => {
    const entries: Array<{ permission: string; label: string }> = [
      { permission: "courses.view", label: "الكورسات" },
      { permission: "users.view", label: "الطلاب والموظفون" },
      { permission: "analytics.view", label: "التحليلات" },
      { permission: "exams.view", label: "الاختبارات" },
      { permission: "media.view", label: "مكتبة الوسائط" },
      { permission: "certificates.view", label: "الشهادات" },
      { permission: "seo.view", label: "تحسين محركات البحث" },
      { permission: "blog.view", label: "المدونة" },
      { permission: "services.view", label: "الخدمات" },
      { permission: "tenant.manage", label: "إعدادات المنصة" },
    ];
    return entries.filter(({ permission }) => previewPermissions.includes(permission));
  }, [previewPermissions]);

  if (!open) return null;

  const toggleRole = (id: string) => {
    setRoleIds((current) => current.includes(id)
      ? current.filter((roleId) => roleId !== id)
      : [...current, id]);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLocalError(null);
    if (!name.trim() || !email.trim()) {
      setLocalError("أدخل الاسم والبريد الإلكتروني أولاً.");
      return;
    }
    if (!member && password.length < 8) {
      setLocalError("كلمة المرور الأولية يجب أن تكون 8 أحرف على الأقل.");
      return;
    }

    const payload: StaffMemberPayload = {
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim() || undefined,
      department: department.trim() || undefined,
      job_title: jobTitle.trim() || undefined,
      must_change_password: mustChangePassword,
      ...(member ? {} : { password }),
      ...(canAssignRoles ? { role_ids: roleIds.map(Number) } : {}),
      ...(canManagePermissions ? { direct_permission_slugs: directPermissions } : {}),
    };
    await onSave(payload);
  };

  return (
    <div className="fixed inset-0 z-[80]">
      <button
        type="button"
        onClick={onClose}
        aria-label="إغلاق نافذة الموظف"
        className="absolute inset-0 bg-slate-950/45 backdrop-blur-sm"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="staff-member-title"
        dir="rtl"
        className="absolute inset-y-0 end-0 flex w-full max-w-3xl flex-col border-s border-border bg-background shadow-2xl"
      >
        <header className="relative overflow-hidden border-b border-border px-5 py-5 sm:px-7">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-l from-primary via-primary/70 to-cyan-400" />
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <UserRound className="h-5 w-5" />
              </span>
              <div>
                <h2 id="staff-member-title" className="text-lg font-bold">
                  {member ? "تعديل بيانات الموظف" : "إضافة موظف جديد"}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  حدّد بيانات الدخول والدور، ثم امنح صلاحيات إضافية عند الحاجة.
                </p>
              </div>
            </div>
            <button type="button" onClick={onClose} className="rounded-xl p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground" aria-label="إغلاق">
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-7 overflow-y-auto px-5 py-6 sm:px-7">
            <section className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold"><UserRound className="h-4 w-4 text-primary" />البيانات الأساسية</div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1.5 text-xs font-medium text-muted-foreground">
                  الاسم الكامل
                  <input value={name} onChange={(event) => setName(event.target.value)} className={inputClass} placeholder="مثال: سارة أحمد" autoComplete="name" />
                </label>
                <label className="space-y-1.5 text-xs font-medium text-muted-foreground">
                  البريد الإلكتروني
                  <span className="relative block"><Mail className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground/60" /><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} className={`${inputClass} ps-10`} placeholder="name@example.com" autoComplete="email" dir="ltr" /></span>
                </label>
                {!member && (
                  <label className="space-y-1.5 text-xs font-medium text-muted-foreground">
                    كلمة المرور الأولية
                    <span className="relative block"><LockKeyhole className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground/60" /><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} className={`${inputClass} ps-10`} placeholder="8 أحرف على الأقل" autoComplete="new-password" dir="ltr" /></span>
                  </label>
                )}
                <label className="space-y-1.5 text-xs font-medium text-muted-foreground">
                  رقم الهاتف
                  <span className="relative block"><Phone className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground/60" /><input value={phone} onChange={(event) => setPhone(event.target.value)} className={`${inputClass} ps-10`} placeholder="اختياري" dir="ltr" /></span>
                </label>
                <label className="space-y-1.5 text-xs font-medium text-muted-foreground">
                  المسمى الوظيفي
                  <input value={jobTitle} onChange={(event) => setJobTitle(event.target.value)} className={inputClass} placeholder="مثال: محرر محتوى" />
                </label>
                <label className="space-y-1.5 text-xs font-medium text-muted-foreground">
                  القسم
                  <input value={department} onChange={(event) => setDepartment(event.target.value)} className={inputClass} placeholder="اختياري" />
                </label>
              </div>
              <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-primary/15 bg-primary/[0.035] p-4">
                <input type="checkbox" checked={mustChangePassword} onChange={(event) => setMustChangePassword(event.target.checked)} className="mt-1 h-4 w-4 accent-primary" />
                <span>
                  <span className="block text-sm font-semibold">إجبار تغيير كلمة المرور عند أول دخول</span>
                  <span className="mt-1 block text-xs leading-5 text-muted-foreground">سيظهر للموظف نموذج تغيير كلمة المرور قبل استخدام لوحة التحكم.</span>
                </span>
              </label>
            </section>

            {canAssignRoles && (
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm font-bold"><ShieldCheck className="h-4 w-4 text-primary" />الأدوار المسندة</div>
                  <span className="text-xs text-muted-foreground">{roleIds.length} دور</span>
                </div>
                {roles.length ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {roles.map((role) => {
                      const checked = roleIds.includes(role.id);
                      return (
                        <label key={role.id} className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3 transition ${checked ? "border-primary/50 bg-primary/5" : "border-border hover:border-primary/30"}`}>
                          <input type="checkbox" checked={checked} onChange={() => toggleRole(role.id)} className="h-4 w-4 accent-primary" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold">{role.name}</span>
                            <span className="mt-0.5 block text-[11px] text-muted-foreground">{role.permissions.length} صلاحية · {role.members_count} عضو</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">لا توجد أدوار مخصصة بعد؛ يمكن إنشاء دور من تبويب الأدوار.</p>
                )}
              </section>
            )}

            {canManagePermissions && (
              <PermissionMatrix
                modules={modules}
                selectedSlugs={directPermissions}
                onChange={setDirectPermissions}
                title="صلاحيات مباشرة إضافية"
              />
            )}

            <section className="rounded-2xl border border-border bg-muted/25 p-4">
              <div className="flex items-center gap-2 text-sm font-bold"><Eye className="h-4 w-4 text-primary" />معاينة ما سيظهر للموظف</div>
              <p className="mt-1 text-xs text-muted-foreground">تُجمع الصلاحيات من الأدوار المحددة والصلاحيات المباشرة.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {visibleSections.length ? visibleSections.map(({ label }) => (
                  <span key={label} className="rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium">{label}</span>
                )) : <span className="text-xs text-muted-foreground">لن تظهر أقسام الإدارة حتى تُمنح صلاحية عرض مناسبة.</span>}
              </div>
              <div className="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground">
                <KeyRound className="h-3.5 w-3.5" />
                {previewPermissions.length} صلاحية فعالة
                {directPermissions.length > 0 && <span>· من بينها {directPermissions.length} مباشرة</span>}
              </div>
              {previewPermissions.length > 0 && (
                <details className="mt-3">
                  <summary className="flex cursor-pointer items-center gap-1 text-xs font-semibold text-primary"><ArrowDownLeft className="h-3.5 w-3.5" />عرض تفاصيل الصلاحيات</summary>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {previewPermissions.map((slug) => <span key={slug} className="rounded-lg bg-background px-2 py-1 text-[10px] text-muted-foreground">{permissionLabel(slug)}</span>)}
                  </div>
                </details>
              )}
            </section>
            {(localError || error) && <p role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">{localError ?? error}</p>}
          </div>

          <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-background/95 px-5 py-4 sm:px-7">
            <span className="text-xs text-muted-foreground">{member ? "سيتم تحديث الصلاحيات فور الحفظ." : "سيُطلب من الموظف تغيير كلمة المرور إذا اخترت ذلك."}</span>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} disabled={saving} className="h-10 rounded-xl border border-border px-4 text-sm font-semibold transition hover:bg-muted disabled:opacity-50">إلغاء</button>
              <button type="submit" disabled={saving} className="h-10 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground shadow-sm transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60">
                {saving ? "جارٍ الحفظ…" : member ? "حفظ التعديلات" : "إنشاء الموظف"}
              </button>
            </div>
          </footer>
        </form>
      </aside>
    </div>
  );
}