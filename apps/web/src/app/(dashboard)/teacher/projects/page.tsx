"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import { Plus, Pencil, Trash2, FolderKanban, ImagePlus, Loader2, ExternalLink } from "lucide-react";
import { AppButton, AppInput, AppTextarea } from "@/components/ui";
import { tenantProjectsApi } from "@/features/projects/api";
import type { ProjectPayload, ProjectRecord, ProjectTeamMember } from "@/features/projects/types";
import { routes } from "@/constants/routes";
import { useActiveTenant } from "@/hooks/useActiveTenant";

const emptyForm = (): ProjectPayload => ({ title: "", slug: "", summary: "", description: "", cover_image: null, gallery_images: [], achievements: [], technologies: [], team_members: [], client_name: "", author_name: "", project_url: "", completed_at: null, is_published: false, sort_order: 0 });
const lines = (value: string) => value.split("\n").map((item) => item.trim()).filter(Boolean);

export default function TenantProjectsPage() {
  const { tenant, hydrated } = useActiveTenant();
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [form, setForm] = useState<ProjectPayload>(emptyForm());
  const [editingId, setEditingId] = useState<number | null>(null);
  const [cover, setCover] = useState<File | null>(null);
  const [gallery, setGallery] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try { setProjects(await tenantProjectsApi.list()); }
    catch (e) { setError(e instanceof Error ? e.message : "تعذر تحميل المشاريع."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { if (tenant?.feature_flags?.has_projects === true) void load(); }, [load, tenant?.feature_flags?.has_projects]);

  const startEdit = (project: ProjectRecord) => {
    setEditingId(project.id);
    setCover(null); setGallery([]); setError("");
    setForm({ title: project.title, slug: project.slug, summary: project.summary ?? "", description: project.description ?? "", cover_image: project.cover_image, gallery_images: project.gallery_images ?? [], achievements: project.achievements ?? [], technologies: project.technologies ?? [], team_members: project.team_members ?? [], client_name: project.client_name ?? "", author_name: project.author_name ?? "", project_url: project.project_url ?? "", completed_at: project.completed_at, is_published: project.is_published, sort_order: project.sort_order });
    document.getElementById("project-editor")?.scrollIntoView({ behavior: "smooth" });
  };
  const reset = () => { setEditingId(null); setForm(emptyForm()); setCover(null); setGallery([]); setError(""); };

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError("");
    try {
      let coverImage = form.cover_image;
      if (cover) coverImage = await tenantProjectsApi.uploadImage(cover);
      const galleryImages = [...form.gallery_images, ...await Promise.all(gallery.map((file) => tenantProjectsApi.uploadImage(file)))];
      const payload = { ...form, cover_image: coverImage, gallery_images: galleryImages };
      const saved = editingId ? await tenantProjectsApi.update(editingId, payload) : await tenantProjectsApi.create(payload);
      setProjects((current) => editingId ? current.map((p) => p.id === saved.id ? saved : p) : [saved, ...current]);
      reset();
    } catch (e) { setError(e instanceof Error ? e.message : "تعذر حفظ المشروع."); }
    finally { setBusy(false); }
  };

  const remove = async (project: ProjectRecord) => {
    if (!window.confirm(`حذف مشروع «${project.title}»؟`)) return;
    try { await tenantProjectsApi.remove(project.id); setProjects((current) => current.filter((p) => p.id !== project.id)); }
    catch (e) { setError(e instanceof Error ? e.message : "تعذر حذف المشروع."); }
  };

  const update = <K extends keyof ProjectPayload>(key: K, value: ProjectPayload[K]) => setForm((current) => ({ ...current, [key]: value }));
  const textField = (label: string, key: "title" | "slug" | "client_name" | "author_name" | "project_url" | "completed_at", placeholder = "") => <label className="grid gap-2 text-sm font-semibold">{label}<AppInput value={form[key] ?? ""} onChange={(e) => update(key, e.target.value || (key === "completed_at" ? null : "") as ProjectPayload[typeof key])} placeholder={placeholder} /></label>;

  if (hydrated && tenant?.feature_flags?.has_projects !== true) return <main dir="rtl" className="mx-auto max-w-2xl p-6 sm:p-12"><section className="rounded-3xl border bg-card p-8 text-center"><FolderKanban className="mx-auto h-10 w-10 text-muted-foreground" /><h1 className="mt-4 text-2xl font-black">معرض المشاريع غير مفعّل</h1><p className="mt-2 text-sm leading-7 text-muted-foreground">اطلب من مسؤول المنصة تفعيل ميزة المشاريع لهذا الموقع حتى تتمكن من إدارة معرض الأعمال.</p></section></main>;

  return <main className="mx-auto max-w-7xl space-y-8 p-4 sm:p-8" dir="rtl">
    <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border bg-gradient-to-l from-primary/10 via-background to-background p-6 sm:p-8">
      <div><p className="text-sm font-bold text-primary">معرض أعمالك</p><h1 className="mt-2 text-3xl font-black">المشاريع</h1><p className="mt-2 max-w-2xl text-muted-foreground">أنشئ ملفاً متكاملاً لكل مشروع، أضف الصور والإنجازات وفريق العمل، ثم انشره في موقعك.</p></div>
      <AppButton onClick={() => { reset(); document.getElementById("project-editor")?.scrollIntoView({ behavior: "smooth" }); }}><Plus className="ms-2 h-4 w-4" /> مشروع جديد</AppButton>
    </header>

    <form id="project-editor" onSubmit={submit} className="scroll-mt-6 space-y-5 rounded-3xl border bg-card p-5 sm:p-7">
      <div className="flex items-center justify-between gap-3"><div><h2 className="text-xl font-bold">{editingId ? "تعديل المشروع" : "إضافة مشروع"}</h2><p className="mt-1 text-sm text-muted-foreground">الحقول الأساسية مطلوبة. يمكنك حفظ المشروع كمسودة.</p></div>{editingId && <AppButton type="button" variant="outline" onClick={reset}>إلغاء التعديل</AppButton>}</div>
      {error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      <div className="grid gap-4 md:grid-cols-2">{textField("اسم المشروع *", "title", "مثال: تطوير منصة تعليمية")}{textField("الرابط المختصر (اختياري)", "slug", "يُنشأ تلقائياً من اسم المشروع")}{textField("العميل / الجهة", "client_name")}{textField("اسم صاحب المشروع", "author_name")}{textField("رابط المشروع", "project_url", "https://")}{textField("تاريخ الإنجاز", "completed_at")}</div>
      <label className="grid gap-2 text-sm font-semibold">نبذة قصيرة<AppTextarea rows={2} maxLength={500} value={form.summary ?? ""} onChange={(e) => update("summary", e.target.value)} /></label>
      <label className="grid gap-2 text-sm font-semibold">تفاصيل المشروع<AppTextarea rows={7} value={form.description ?? ""} onChange={(e) => update("description", e.target.value)} placeholder="التحدي، الحل، ونطاق العمل..." /></label>
      <div className="grid gap-4 md:grid-cols-2"><label className="grid gap-2 text-sm font-semibold">الصورة الرئيسية<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(e) => setCover(e.target.files?.[0] ?? null)} className="rounded-xl border p-3" />{form.cover_image && !cover && <span className="text-xs text-muted-foreground">الصورة الحالية محفوظة</span>}</label><label className="grid gap-2 text-sm font-semibold">صور إضافية<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple onChange={(e) => setGallery(Array.from(e.target.files ?? []))} className="rounded-xl border p-3" />{form.gallery_images.length > 0 && <span className="text-xs text-muted-foreground">{form.gallery_images.length} صورة محفوظة، سيتم الاحتفاظ بها</span>}</label></div>
      <div className="grid gap-4 md:grid-cols-2"><label className="grid gap-2 text-sm font-semibold">الإنجازات (كل إنجاز في سطر)<AppTextarea rows={4} value={(form.achievements ?? []).join("\n")} onChange={(e) => update("achievements", lines(e.target.value))} /></label><label className="grid gap-2 text-sm font-semibold">التقنيات المستخدمة (كل تقنية في سطر)<AppTextarea rows={4} value={(form.technologies ?? []).join("\n")} onChange={(e) => update("technologies", lines(e.target.value))} /></label></div>
      <label className="grid gap-2 text-sm font-semibold">فريق العمل (كل سطر: الاسم | الدور)<AppTextarea rows={3} value={(form.team_members ?? []).map((member) => `${member.name}${member.role ? ` | ${member.role}` : ""}`).join("\n")} onChange={(e) => update("team_members", lines(e.target.value).map((line): ProjectTeamMember => { const [name = "", role] = line.split("|"); return { name: name.trim(), role: role?.trim() || null }; }))} /></label>
      <div className="flex flex-wrap items-center gap-5 border-t pt-4"><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={form.is_published} onChange={(e) => update("is_published", e.target.checked)} className="h-4 w-4" /> نشر المشروع للزوار</label><label className="flex items-center gap-2 text-sm">ترتيب العرض<AppInput type="number" min="0" className="w-24" value={form.sort_order} onChange={(e) => update("sort_order", Number(e.target.value))} /></label><AppButton type="submit" disabled={busy || !form.title.trim()}>{busy ? <Loader2 className="ms-2 h-4 w-4 animate-spin" /> : <ImagePlus className="ms-2 h-4 w-4" />}{busy ? "جارٍ الحفظ..." : editingId ? "حفظ التعديلات" : "حفظ المشروع"}</AppButton></div>
    </form>

    <section><div className="mb-4 flex items-center justify-between"><h2 className="text-xl font-bold">مشاريع المؤسسة <span className="text-sm font-normal text-muted-foreground">({projects.length})</span></h2></div>{loading ? <div className="flex justify-center p-12"><Loader2 className="h-7 w-7 animate-spin" /></div> : projects.length === 0 ? <div className="rounded-3xl border border-dashed p-12 text-center"><FolderKanban className="mx-auto h-10 w-10 text-muted-foreground" /><p className="mt-4 font-bold">لا توجد مشاريع بعد</p><p className="mt-1 text-sm text-muted-foreground">أضف مشروعك الأول لبدء بناء معرض أعمال المؤسسة.</p></div> : <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{projects.map((project) => <article key={project.id} className="overflow-hidden rounded-2xl border bg-card"><div className="relative aspect-[16/9] bg-muted">{project.cover_image ? <Image src={project.cover_image} alt={project.title} fill unoptimized className="object-cover" /> : <div className="flex h-full items-center justify-center"><FolderKanban className="h-10 w-10 text-muted-foreground" /></div>}</div><div className="space-y-3 p-4"><div className="flex items-start justify-between gap-2"><div><h3 className="font-bold">{project.title}</h3><p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{project.summary}</p></div><span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${project.is_published ? "bg-emerald-500/10 text-emerald-700" : "bg-muted text-muted-foreground"}`}>{project.is_published ? "منشور" : "مسودة"}</span></div><div className="flex items-center justify-between border-t pt-3"><a className="text-xs font-semibold text-primary hover:underline" href={`${routes.publicProjects}/${project.slug}`} target="_blank" rel="noreferrer">معاينة <ExternalLink className="inline h-3 w-3" /></a><div className="flex gap-2"><AppButton size="sm" variant="outline" onClick={() => startEdit(project)}><Pencil className="h-4 w-4" /></AppButton><AppButton size="sm" variant="destructive" onClick={() => void remove(project)}><Trash2 className="h-4 w-4" /></AppButton></div></div></div></article>)}</div>}</section>
  </main>;
}
