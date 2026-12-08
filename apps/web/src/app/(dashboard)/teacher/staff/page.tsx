"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BriefcaseBusiness, KeyRound, Plus, ShieldCheck, UsersRound } from "lucide-react";
import { AppPage, AppPageHeader, AppCard, AppCardContent, AppCardDescription, AppCardHeader, AppCardTitle, AppButton, AppInput, AppTabs, AppTabsContent, AppTabsList, AppTabsTrigger } from "@/components/ui";
import { PermissionGuard } from "@/components/ui/PermissionGuard";
import api from "@/services/api/axios";

type Role = { id: string; name: string; slug: string; permissions?: Permission[] };
type Permission = { id: string; slug: string; name: string; description?: string };
type Member = { id: string; fullName: string; email: string; status: string; roles: { id: string; name: string; slug: string }[] };
type Matrix = { roles: Role[]; permissions: Permission[]; matrix: Record<string, Record<string, boolean>> };

const moduleLabels: Record<string, string> = {
  tenant: "إدارة المنصة", education_features: "الميزات التعليمية", news: "الأخبار", stages: "المراحل الدراسية", subjects: "المواد الدراسية",
  users: "الموظفون والطلاب", roles: "الأدوار", permissions: "الصلاحيات", categories: "التصنيفات", courses: "الكورسات", enrollments: "الاشتراكات",
  certificates: "الشهادات", analytics: "التحليلات", modules: "وحدات الكورس", sections: "الأقسام", lessons: "الدروس", questions: "الأسئلة", exams: "الاختبارات",
  banks: "بنوك الأسئلة", "question-categories": "تصنيفات الأسئلة", media: "مكتبة الوسائط", "recharge-codes": "أكواد الشحن", "payment-gateway": "بوابة الدفع", seo: "تحسين محركات البحث",
  blog: "المدونة", services: "الخدمات", "activity-log": "سجل النشاط", "audit-log": "سجل التدقيق",
};

function StaffManagementPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState("employees");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [roleId, setRoleId] = useState("");
  const [newRole, setNewRole] = useState("");
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);
  const [editingRole, setEditingRole] = useState<string | null>(null);

  const membersQuery = useQuery<Member[]>({ queryKey: ["staff-members"], queryFn: async () => { const { data } = await api.get("/users", { params: { per_page: 200 } }); return (data.data ?? []).map((item: any) => ({ id: String(item.id), fullName: item.user?.name ?? item.name ?? "", email: item.user?.email ?? item.email ?? "", status: item.status ?? "active", roles: (item.roles ?? []).map((role: any) => ({ id: String(role.id), name: role.name, slug: role.slug })) })); } });
  const matrixQuery = useQuery({ queryKey: ["staff-permission-matrix"], queryFn: async () => { await api.get("/permissions"); return (await api.get<Matrix>("/permissions/matrix")).data; } });
  const roles = matrixQuery.data?.roles ?? [];
  const permissions = matrixQuery.data?.permissions ?? [];
  const employees: Member[] = (membersQuery.data ?? []).filter((u) => u.roles.some((r) => !["student", "instructor", "admin", "tenant_owner"].includes(r.slug)));

  const createEmployee = useMutation({ mutationFn: async () => api.post("/users", { name, email, password, department: "support", job_title: "موظف", role_ids: roleId ? [Number(roleId)] : [], status: "active" }), onSuccess: () => { setName(""); setEmail(""); setPassword(""); void qc.invalidateQueries({ queryKey: ["staff-members"] }); } });
  const createRole = useMutation({ mutationFn: async () => api.post("/roles", { name: newRole, permission_ids: selectedPermissions }), onSuccess: () => { setNewRole(""); setSelectedPermissions([]); void qc.invalidateQueries({ queryKey: ["staff-permission-matrix"] }); } });
  const assignRole = useMutation({ mutationFn: async ({ memberId, nextRoleId }: { memberId: string; nextRoleId: string }) => api.put(`/users/${memberId}`, { role_ids: [Number(nextRoleId)] }), onSuccess: () => void qc.invalidateQueries({ queryKey: ["staff-members"] }) });
  const saveRolePermissions = useMutation({ mutationFn: async ({ id, ids }: { id: string; ids: string[] }) => api.put("/permissions/matrix", { role_id: id, permission_ids: ids }), onSuccess: () => { setEditingRole(null); void qc.invalidateQueries({ queryKey: ["staff-permission-matrix"] }); } });

  const groupedPermissions = useMemo(() => permissions.reduce<Record<string, Permission[]>>((all, p) => { const key = p.slug.split(".")[0] ?? "other"; (all[key] ??= []).push(p); return all; }, {}), [permissions]);
  const togglePermission = (id: string) => setSelectedPermissions((old) => old.includes(id) ? old.filter((x) => x !== id) : [...old, id]);
  const permissionLabel = (p: Permission) => { const [, action = "إدارة"] = p.slug.split("."); const module = p.slug.split(".")[0] ?? "other"; const actions: Record<string, string> = { view: "عرض", create: "إنشاء", update: "تعديل", delete: "حذف", publish: "نشر", archive: "أرشفة", restore: "استعادة", feature: "تمييز", reorder: "ترتيب", invite: "دعوة", manage: "إدارة", assign: "تعيين", assign_instructors: "تعيين المدربين", manage_settings: "إدارة الإعدادات", activate: "تفعيل", download: "تنزيل", upload: "رفع" }; return `${actions[action] ?? action} ${moduleLabels[module] ?? module}`; };
  const permissionChecklist = (selected: string[], toggle: (id: string) => void) => <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{Object.entries(groupedPermissions).map(([module, items]) => <div key={module} className="rounded-xl border border-border p-3"><h3 className="mb-2 text-sm font-bold">{moduleLabels[module] ?? module}</h3><div className="grid gap-1.5">{items.map((p) => <label key={p.id} className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={selected.includes(p.id)} onChange={() => toggle(p.id)} />{permissionLabel(p)}</label>)}</div></div>)}</div>;

  return <AppPage maxWidth="xl"><AppPageHeader title="الموظفون والأدوار" description="أنشئ حسابات فريقك، وحدد بدقة الصفحات والإجراءات المتاحة لكل دور." />
    <AppTabs value={tab} onValueChange={setTab}>
      <AppTabsList><AppTabsTrigger value="employees"><UsersRound className="me-2 h-4 w-4"/>الموظفون</AppTabsTrigger><AppTabsTrigger value="roles"><ShieldCheck className="me-2 h-4 w-4"/>الأدوار والصلاحيات</AppTabsTrigger></AppTabsList>
      <AppTabsContent value="employees" className="space-y-5">
        <AppCard><AppCardHeader><AppCardTitle className="flex items-center gap-2"><Plus className="h-4 w-4"/>إضافة موظف</AppCardTitle><AppCardDescription>أدخل البريد وكلمة مرور أولية، ثم اربط الحساب بدور. يمكن للمسؤول تغيير الدور والصلاحيات لاحقًا.</AppCardDescription></AppCardHeader><AppCardContent className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          <AppInput placeholder="اسم الموظف" value={name} onChange={(e) => setName(e.target.value)} /><AppInput type="email" placeholder="البريد الإلكتروني" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} /><AppInput type="password" placeholder="كلمة مرور أولية" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} /><select className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={roleId} onChange={(e) => setRoleId(e.target.value)}><option value="">اختر الدور</option>{roles.filter((r) => !["student", "instructor", "admin", "tenant_owner"].includes(r.slug)).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select><AppButton disabled={!name.trim() || !email.trim() || password.length < 8 || !roleId || createEmployee.isPending} onClick={() => createEmployee.mutate()}>{createEmployee.isPending ? "جارٍ الإنشاء…" : "إنشاء الحساب"}</AppButton>
          {createEmployee.isError && <p className="text-sm text-destructive md:col-span-5">تعذر إنشاء الحساب. تحقق من البريد وكلمة المرور، أو راجع صلاحيات إدارة المستخدمين.</p>}
        </AppCardContent></AppCard>
        <AppCard><AppCardHeader><AppCardTitle>فريق العمل</AppCardTitle><AppCardDescription>حسابات الموظفين المرتبطة بأدوار مخصصة داخل هذه الأكاديمية.</AppCardDescription></AppCardHeader><AppCardContent>
          {membersQuery.isLoading ? <p className="py-8 text-center text-sm text-muted-foreground">جارٍ تحميل الموظفين…</p> : employees.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-start text-muted-foreground"><th className="p-3 text-start">الموظف</th><th className="p-3 text-start">البريد</th><th className="p-3 text-start">الدور</th><th className="p-3 text-start">الحالة</th></tr></thead><tbody>{employees.map((m) => <tr key={m.id} className="border-b last:border-0"><td className="p-3 font-semibold">{m.fullName}</td><td className="p-3" dir="ltr">{m.email}</td><td className="p-3"><select aria-label={`دور ${m.fullName}`} className="h-9 rounded-md border border-input bg-background px-2 text-xs" value={m.roles[0]?.id ?? ""} disabled={assignRole.isPending} onChange={(e) => assignRole.mutate({ memberId: m.id, nextRoleId: e.target.value })}>{roles.filter((r) => !["student", "instructor", "admin", "tenant_owner"].includes(r.slug)).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></td><td className="p-3">{m.status === "active" ? "نشط" : m.status}</td></tr>)}</tbody></table></div> : <p className="py-8 text-center text-sm text-muted-foreground">لا يوجد موظفون بعد. أنشئ دورًا مخصصًا أولًا ثم أضف الموظفين.</p>}
        </AppCardContent></AppCard>
      </AppTabsContent>
      <AppTabsContent value="roles" className="space-y-5">
        <AppCard><AppCardHeader><AppCardTitle className="flex items-center gap-2"><KeyRound className="h-4 w-4"/>إنشاء دور مخصص</AppCardTitle><AppCardDescription>اختر الصلاحيات حسب الوحدة والإجراء. مثال: امنح الكورسات عرضًا وإنشاءً وتعديلًا دون الحذف.</AppCardDescription></AppCardHeader><AppCardContent className="space-y-4"><div className="flex gap-2"><AppInput placeholder="اسم الدور، مثل محرر الكورسات" value={newRole} onChange={(e) => setNewRole(e.target.value)} /><AppButton disabled={!newRole.trim() || selectedPermissions.length === 0 || createRole.isPending} onClick={() => createRole.mutate()}><Plus className="me-1 h-4 w-4"/>إنشاء الدور</AppButton></div>{permissionChecklist(selectedPermissions, togglePermission)}{createRole.isError && <p className="text-sm text-destructive">تعذر إنشاء الدور. تأكد من امتلاكك صلاحية إدارة الأدوار.</p>}</AppCardContent></AppCard>
        <AppCard><AppCardHeader><AppCardTitle>الأدوار الحالية</AppCardTitle><AppCardDescription>عدّل الصلاحيات الفعلية للأدوار. التغييرات تُطبق على الموظفين المرتبطين مباشرة.</AppCardDescription></AppCardHeader><AppCardContent className="space-y-3">{roles.filter((r) => !["student", "instructor", "admin", "tenant_owner"].includes(r.slug)).map((role) => { const selected = permissions.filter((p) => matrixQuery.data?.matrix[String(role.id)]?.[String(p.id)]).map((p) => p.id); const isEditing = editingRole === role.id; return <details key={role.id} className="rounded-xl border border-border p-4"><summary className="cursor-pointer font-bold">{role.name}<span className="ms-2 text-xs font-normal text-muted-foreground">{selected.length} صلاحية</span></summary><div className="mt-4 space-y-4">{isEditing ? permissionChecklist(selectedPermissions, togglePermission) : <div className="flex flex-wrap gap-2">{selected.map((id) => <span key={id} className="rounded-full bg-muted px-2.5 py-1 text-xs">{permissions.find((p) => p.id === id)?.name}</span>)}</div>}<div className="flex justify-end gap-2"><AppButton variant="outline" onClick={() => { setEditingRole(role.id); setSelectedPermissions(selected); }}>تعديل الصلاحيات</AppButton>{isEditing && <AppButton disabled={saveRolePermissions.isPending} onClick={() => saveRolePermissions.mutate({ id: role.id, ids: selectedPermissions })}>حفظ التغييرات</AppButton>}</div></div></details>; })}{roles.filter((r) => !["student", "instructor", "admin", "tenant_owner"].includes(r.slug)).length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">أنشئ دورًا مخصصًا لتبدأ تحديد صلاحيات الفريق.</p>}</AppCardContent></AppCard>
      </AppTabsContent>
    </AppTabs>
  </AppPage>;
}

export default function StaffPage() { return <PermissionGuard permission="permissions.manage"><StaffManagementPage /></PermissionGuard>; }
