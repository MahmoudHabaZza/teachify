"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Eye, Layers3, ShieldCheck, Sparkles, X } from "lucide-react";
import type { StaffPermission, StaffRole, StaffRolePayload } from "../api";
import { permissionLabel } from "../permission-labels";
import { PermissionMatrix } from "./PermissionMatrix";

interface RoleEditorDrawerProps {
  open: boolean;
  role: StaffRole | null;
  modules: Record<string, StaffPermission[]>;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (payload: StaffRolePayload) => Promise<void>;
}

const templates: Array<{ name: string; description: string; permissions: string[] }> = [
  { name: "محرر الكورسات", description: "عرض وإنشاء وتعديل الكورسات", permissions: ["courses.view", "courses.create", "courses.update"] },
  { name: "منسق الطلاب", description: "متابعة الطلاب والاشتراكات والشهادات", permissions: ["users.view", "enrollments.view", "certificates.view"] },
  { name: "مدير المحتوى", description: "إدارة الأخبار ومحتوى المدونة", permissions: ["news.manage", "blog.view", "blog.create", "blog.update"] },
  { name: "قارئ التقارير", description: "عرض التحليلات وسجلات النشاط", permissions: ["analytics.view", "activity-log.view"] },
];

export function RoleEditorDrawer({ open, role, modules, saving, error, onClose, onSave }: RoleEditorDrawerProps) {
  const [name, setName] = useState("");
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);
  const availableSlugs = useMemo(() => new Set(Object.values(modules).flatMap((items) => items.map(({ slug }) => slug))), [modules]);

  useEffect(() => {
    if (!open) return;
    setName(role?.name ?? "");
    setSelectedPermissions(role?.permissions.map(({ slug }) => slug) ?? []);
    setLocalError(null);
  }, [open, role]);

  const visibleSections = useMemo(() => {
    const items: Array<{ permission: string; label: string }> = [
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
    return items.filter(({ permission }) => selectedPermissions.includes(permission));
  }, [selectedPermissions]);

  if (!open) return null;

  const applyTemplate = (permissions: string[]) => {
    setSelectedPermissions(permissions.filter((slug) => availableSlugs.has(slug)));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) {
      setLocalError("اكتب اسماً واضحاً للدور.");
      return;
    }
    setLocalError(null);
    await onSave({ name: name.trim(), permission_slugs: selectedPermissions });
  };

  return (
    <div className="fixed inset-0 z-[80]">
      <button type="button" onClick={onClose} aria-label="إغلاق محرر الدور" className="absolute inset-0 bg-slate-950/45 backdrop-blur-sm" />
      <aside role="dialog" aria-modal="true" aria-labelledby="staff-role-title" dir="rtl" className="absolute inset-y-0 end-0 flex w-full max-w-4xl flex-col border-s border-border bg-background shadow-2xl">
        <header className="relative overflow-hidden border-b border-border px-5 py-5 sm:px-7">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-l from-violet-500 via-primary to-cyan-400" />
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-violet-500/10 text-violet-600"><ShieldCheck className="h-5 w-5" /></span>
              <div>
                <h2 id="staff-role-title" className="text-lg font-bold">{role ? "تعديل الدور" : "إنشاء دور جديد"}</h2>
                <p className="mt-1 text-sm text-muted-foreground">اجمع صلاحيات محددة في دور واحد ثم أسنده للموظفين عند الحاجة.</p>
              </div>
            </div>
            <button type="button" onClick={onClose} className="rounded-xl p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground" aria-label="إغلاق"><X className="h-5 w-5" /></button>
          </div>
        </header>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-6 overflow-y-auto px-5 py-6 sm:px-7">
            <label className="block max-w-xl space-y-1.5 text-xs font-medium text-muted-foreground">
              اسم الدور
              <input value={name} onChange={(event) => setName(event.target.value)} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/10" placeholder="مثال: مشرف محتوى" />
            </label>

            {!role && (
              <section className="space-y-3 rounded-2xl border border-primary/15 bg-primary/[0.025] p-4">
                <div className="flex items-center gap-2 text-sm font-bold"><Sparkles className="h-4 w-4 text-primary" />ابدأ من قالب جاهز</div>
                <p className="text-xs text-muted-foreground">القوالب تختار عناصر موجودة فعلياً في كتالوج الصلاحيات، ويمكنك تعديلها بالكامل.</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {templates.map((template) => (
                    <button key={template.name} type="button" onClick={() => applyTemplate(template.permissions)} className="rounded-xl border border-border bg-background p-3 text-start transition hover:border-primary/40 hover:bg-primary/[0.035]">
                      <span className="block text-sm font-semibold">{template.name}</span>
                      <span className="mt-1 block text-xs text-muted-foreground">{template.description}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            <PermissionMatrix
              modules={modules}
              selectedSlugs={selectedPermissions}
              onChange={setSelectedPermissions}
              title="مصفوفة الصلاحيات"
            />

            <section className="rounded-2xl border border-border bg-muted/25 p-4">
              <div className="flex items-center gap-2 text-sm font-bold"><Eye className="h-4 w-4 text-primary" />معاينة الوصول</div>
              <p className="mt-1 text-xs text-muted-foreground">الأقسام الظاهرة تعتمد على صلاحيات العرض الموجودة ضمن هذا الدور.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {visibleSections.length ? visibleSections.map(({ label }) => <span key={label} className="rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium">{label}</span>) : <span className="text-xs text-muted-foreground">لا تظهر أقسام لوحة التحكم حتى تُمنح صلاحية عرض.</span>}
              </div>
              <div className="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground"><Layers3 className="h-3.5 w-3.5" />{selectedPermissions.length} صلاحية مختارة</div>
              {selectedPermissions.length > 0 && (
                <details className="mt-3">
                  <summary className="cursor-pointer text-xs font-semibold text-primary">عرض أسماء الصلاحيات</summary>
                  <div className="mt-2 flex flex-wrap gap-1.5">{selectedPermissions.map((slug) => <span key={slug} className="rounded-lg bg-background px-2 py-1 text-[10px] text-muted-foreground">{permissionLabel(slug)}</span>)}</div>
                </details>
              )}
            </section>
            {(localError || error) && <p role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">{localError ?? error}</p>}
          </div>

          <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-background/95 px-5 py-4 sm:px-7">
            <span className="text-xs text-muted-foreground">{selectedPermissions.length} صلاحية · {role?.members_count ?? 0} موظف مرتبط</span>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} disabled={saving} className="h-10 rounded-xl border border-border px-4 text-sm font-semibold transition hover:bg-muted disabled:opacity-50">إلغاء</button>
              <button type="submit" disabled={saving} className="h-10 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60">{saving ? "جارٍ الحفظ…" : role ? "حفظ الدور" : "إنشاء الدور"}</button>
            </div>
          </footer>
        </form>
      </aside>
    </div>
  );
}