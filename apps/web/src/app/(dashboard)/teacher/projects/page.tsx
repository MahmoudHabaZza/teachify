"use client";

import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import {
  ArrowUpRight, BadgeCheck, CalendarDays, Check, CheckCircle2,
  CirclePlus, ClipboardList, Eye, FileText, FolderKanban,
  ImagePlus, Images, Loader2, Pencil, Plus, Rocket, Sparkles, Tag, Trash2,
  UsersRound, X,
} from "lucide-react";
import { AppButton, AppInput, AppTextarea } from "@/components/ui";
import { tenantProjectsApi } from "@/features/projects/api";
import type { ProjectPayload, ProjectRecord, ProjectTeamMember } from "@/features/projects/types";
import { routes } from "@/constants/routes";
import { useActiveTenant } from "@/hooks/useActiveTenant";

const emptyForm = (): ProjectPayload => ({
  title: "", slug: "", summary: "", description: "", cover_image: null,
  gallery_images: [], achievements: [], technologies: [], team_members: [],
  client_name: "", author_name: "", project_url: "", completed_at: null,
  is_published: false, sort_order: 0,
});

function getErrorMessage(error: unknown, fallback: string): string {
  const value = error as {
    message?: string;
    response?: { data?: { message?: string; errors?: Record<string, string | string[]> } };
  } | null;
  const data = value?.response?.data;
  const validation = Object.values(data?.errors ?? {}).flat()[0];
  return (typeof validation === "string" ? validation : null) || data?.message || value?.message || fallback;
}

function SectionHeading({ icon: Icon, title, description, number }: {
  icon: typeof FileText; title: string; description: string; number: string;
}) {
  return <div className="mb-5 flex items-start gap-3">
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Icon className="h-5 w-5" /></span>
    <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><h3 className="font-bold">{title}</h3><span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold text-muted-foreground">{number}</span></div><p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p></div>
  </div>;
}

function Field({ label, hint, required, children }: { label: string; hint?: string; required?: boolean; children: ReactNode }) {
  return <label className="grid min-w-0 gap-2 text-sm font-semibold"><span>{label}{required && <span className="ms-1 text-destructive">*</span>}</span>{children}{hint && <span className="text-[11px] font-normal leading-5 text-muted-foreground">{hint}</span>}</label>;
}

function ImagePreview({ source, alt, className }: { source: string | File; alt: string; className: string }) {
  const [url, setUrl] = useState(typeof source === "string" ? source : "");
  useEffect(() => {
    if (typeof source === "string") { setUrl(source); return; }
    const objectUrl = URL.createObjectURL(source);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [source]);
  return url ? <Image src={url} alt={alt} fill unoptimized className={className} /> : null;
}

function ChipEditor({
  label, description, icon: Icon, items, onChange, placeholder, maxItems,
}: {
  label: string; description: string; icon: typeof Tag; items: string[];
  onChange: (items: string[]) => void; placeholder: string; maxItems: number;
}) {
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const value = raw.trim().replace(/,$/, "");
    if (!value || items.length >= maxItems || items.some((item) => item.toLocaleLowerCase() === value.toLocaleLowerCase())) return;
    onChange([...items, value]);
    setDraft("");
  };
  return <div className="rounded-2xl border bg-background p-4 sm:p-5">
    <div className="mb-4 flex items-start gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-muted text-primary"><Icon className="h-4 w-4" /></span><div><p className="text-sm font-bold">{label}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p></div></div>
    <div className="flex gap-2"><AppInput value={draft} maxLength={label.includes("إنجاز") ? 300 : 80} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === ",") { event.preventDefault(); add(draft); } }} placeholder={placeholder} /><AppButton type="button" variant="outline" aria-label={`إضافة ${label}`} disabled={!draft.trim() || items.length >= maxItems} onClick={() => add(draft)}><Plus className="h-4 w-4" /></AppButton></div>
    {items.length > 0 ? <div className="mt-4 flex flex-wrap gap-2">{items.map((item, index) => <span key={`${item}-${index}`} className="inline-flex max-w-full items-center gap-2 rounded-xl border bg-muted/50 px-3 py-2 text-xs font-semibold"><span className="truncate">{label.includes("إنجاز") && <CheckCircle2 className="me-1 inline h-3.5 w-3.5 text-emerald-600" />}{item}</span><button type="button" onClick={() => onChange(items.filter((_, itemIndex) => itemIndex !== index))} aria-label={`حذف ${item}`} className="rounded-full p-0.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><X className="h-3.5 w-3.5" /></button></span>)}</div> : <p className="mt-4 rounded-xl border border-dashed px-3 py-2.5 text-xs text-muted-foreground">أضف {label.includes("إنجاز") ? "أول نتيجة حققها المشروع" : "أول تقنية استخدمها الفريق"}.</p>}
    <p className="mt-3 text-end text-[10px] text-muted-foreground">{items.length} / {maxItems}</p>
  </div>;
}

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
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try { setProjects(await tenantProjectsApi.list()); }
    catch (e) { setError(getErrorMessage(e, "تعذر تحميل المشاريع. حاول تحديث الصفحة.")); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { if (tenant?.feature_flags?.has_projects === true) void load(); }, [load, tenant?.feature_flags?.has_projects]);

  const previewImage = cover ?? form.cover_image;
  const setValue = <K extends keyof ProjectPayload>(key: K, value: ProjectPayload[K]) => setForm((current) => ({ ...current, [key]: value }));
  const reset = () => { setEditingId(null); setForm(emptyForm()); setCover(null); setGallery([]); setError(""); setNotice(""); };
  const startEdit = (project: ProjectRecord) => {
    setEditingId(project.id); setCover(null); setGallery([]); setError(""); setNotice("");
    setForm({
      title: project.title, slug: project.slug, summary: project.summary ?? "", description: project.description ?? "",
      cover_image: project.cover_image, gallery_images: project.gallery_images ?? [], achievements: project.achievements ?? [],
      technologies: project.technologies ?? [], team_members: project.team_members ?? [], client_name: project.client_name ?? "",
      author_name: project.author_name ?? "", project_url: project.project_url ?? "", completed_at: project.completed_at,
      is_published: project.is_published, sort_order: project.sort_order,
    });
    document.getElementById("project-editor")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const onGallerySelect = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files ?? []);
    const total = (form.gallery_images?.length ?? 0) + gallery.length;
    setGallery((current) => [...current, ...selected].slice(0, Math.max(0, 24 - (form.gallery_images?.length ?? 0))));
    if (total + selected.length > 24) setNotice("الحد الأقصى لمعرض الصور هو 24 صورة.");
    event.target.value = "";
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      let coverImage = form.cover_image;
      if (cover) coverImage = await tenantProjectsApi.uploadImage(cover);
      const galleryImages = [...(form.gallery_images ?? []), ...await Promise.all(gallery.map((file) => tenantProjectsApi.uploadImage(file)))];
      const payload: ProjectPayload = { ...form, team_members: form.team_members.filter((member) => member.name.trim()), cover_image: coverImage, gallery_images: galleryImages };
      const saved = editingId ? await tenantProjectsApi.update(editingId, payload) : await tenantProjectsApi.create(payload);
      setProjects((current) => editingId ? current.map((project) => project.id === saved.id ? saved : project) : [saved, ...current]);
      reset(); setNotice(editingId ? "تم حفظ تعديلات المشروع بنجاح." : "تم إنشاء المشروع بنجاح.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) { setError(getErrorMessage(e, "تعذر حفظ المشروع. راجع الحقول وحاول مرة أخرى.")); }
    finally { setBusy(false); }
  };

  const remove = async (project: ProjectRecord) => {
    if (!window.confirm(`حذف مشروع «${project.title}»؟`)) return;
    try { await tenantProjectsApi.remove(project.id); setProjects((current) => current.filter((item) => item.id !== project.id)); setNotice("تم نقل المشروع إلى سلة المحذوفات."); }
    catch (e) { setError(getErrorMessage(e, "تعذر حذف المشروع.")); }
  };

  const stats = useMemo(() => ({ total: projects.length, published: projects.filter((project) => project.is_published).length, drafts: projects.filter((project) => !project.is_published).length }), [projects]);

  if (hydrated && tenant?.feature_flags?.has_projects !== true) return <main dir="rtl" className="mx-auto max-w-2xl p-6 sm:p-12"><section className="rounded-3xl border bg-card p-8 text-center"><FolderKanban className="mx-auto h-10 w-10 text-muted-foreground" /><h1 className="mt-4 text-2xl font-black">معرض المشاريع غير مفعّل</h1><p className="mt-2 text-sm leading-7 text-muted-foreground">اطلب من مسؤول المنصة تفعيل ميزة المشاريع لهذا الموقع حتى تتمكن من إدارة معرض الأعمال.</p></section></main>;

  return <main dir="rtl" className="mx-auto max-w-[1440px] space-y-7 p-4 pb-12 sm:p-7 lg:p-9">
    <header className="relative isolate overflow-hidden rounded-[2rem] border bg-gradient-to-br from-card via-card to-primary/10 p-6 shadow-sm sm:p-9">
      <div className="pointer-events-none absolute -left-12 -top-20 -z-10 h-64 w-64 rounded-full bg-primary/10 blur-3xl" />
      <div className="flex flex-wrap items-end justify-between gap-5"><div className="max-w-2xl"><span className="inline-flex items-center gap-2 rounded-full border bg-background/80 px-3 py-1.5 text-xs font-bold text-primary"><Sparkles className="h-3.5 w-3.5" /> معرض الأعمال</span><h1 className="mt-4 text-3xl font-black tracking-tight sm:text-4xl">المشاريع</h1><p className="mt-3 leading-7 text-muted-foreground">حوّل أعمال مؤسستك إلى قصص نجاح متكاملة بالصور والنتائج وفريق التنفيذ، واعرضها باحتراف على موقعك.</p></div><AppButton onClick={() => { reset(); document.getElementById("project-editor")?.scrollIntoView({ behavior: "smooth", block: "start" }); }} className="h-11 rounded-xl px-5"><CirclePlus className="ms-2 h-4 w-4" /> مشروع جديد</AppButton></div>
      <div className="mt-7 grid max-w-xl grid-cols-3 gap-3">{[{ label: "كل المشاريع", value: stats.total, icon: FolderKanban }, { label: "منشور", value: stats.published, icon: Eye }, { label: "مسودة", value: stats.drafts, icon: ClipboardList }].map(({ label, value, icon: Icon }) => <div key={label} className="rounded-2xl border bg-background/70 p-3 backdrop-blur sm:p-4"><div className="flex items-center gap-2 text-muted-foreground"><Icon className="h-4 w-4 text-primary" /><span className="text-xs font-semibold">{label}</span></div><p className="mt-2 text-2xl font-black tabular-nums">{value}</p></div>)}</div>
    </header>

    {notice && <div role="status" className="flex items-start gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4 text-sm text-emerald-800"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" /><span className="flex-1">{notice}</span><button type="button" onClick={() => setNotice("")} aria-label="إغلاق" className="text-emerald-800/70"><X className="h-4 w-4" /></button></div>}
    {error && <div role="alert" className="flex items-start gap-3 rounded-2xl border border-destructive/25 bg-destructive/5 p-4 text-sm text-destructive"><X className="mt-0.5 h-5 w-5 shrink-0" /><span className="flex-1">{error}</span><button type="button" onClick={() => setError("")} aria-label="إغلاق" className="text-destructive/70"><X className="h-4 w-4" /></button></div>}

    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_330px]">
      <form id="project-editor" onSubmit={submit} className="scroll-mt-5 space-y-5">
        <section className="rounded-3xl border bg-card p-5 shadow-sm sm:p-7">
          <SectionHeading icon={FileText} number="01" title="هوية المشروع" description="اسم واضح ووصف مختصر يساعد الزائر على فهم قيمة المشروع." />
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="اسم المشروع" required><AppInput required maxLength={180} value={form.title} onChange={(e) => setValue("title", e.target.value)} placeholder="مثال: تطوير منصة تعليمية متكاملة" className="h-11 rounded-xl" /></Field>
            <Field label="الرابط المختصر" hint="اتركه فارغاً لإنشائه تلقائياً من اسم المشروع."><AppInput dir="ltr" value={form.slug ?? ""} onChange={(e) => setValue("slug", e.target.value)} placeholder="project-name" className="h-11 rounded-xl text-left" /></Field>
            <Field label="العميل أو الجهة"><AppInput maxLength={180} value={form.client_name ?? ""} onChange={(e) => setValue("client_name", e.target.value)} placeholder="اسم العميل أو الجهة" className="h-11 rounded-xl" /></Field>
            <Field label="صاحب المشروع أو المسؤول"><AppInput maxLength={180} value={form.author_name ?? ""} onChange={(e) => setValue("author_name", e.target.value)} placeholder="الاسم الذي سيظهر للزوار" className="h-11 rounded-xl" /></Field>
            <Field label="رابط المشروع" hint="اختياري، يبدأ بـ https://"><AppInput type="url" dir="ltr" value={form.project_url ?? ""} onChange={(e) => setValue("project_url", e.target.value)} placeholder="https://example.com" className="h-11 rounded-xl text-left" /></Field>
            <Field label="تاريخ الإنجاز"><span className="relative"><CalendarDays className="pointer-events-none absolute end-3 top-3 h-4 w-4 text-muted-foreground" /><AppInput type="date" dir="ltr" value={form.completed_at ?? ""} onChange={(e) => setValue("completed_at", e.target.value || null)} className="h-11 rounded-xl text-left" /></span></Field>
            <div className="md:col-span-2"><Field label="نبذة المشروع" hint={`${(form.summary ?? "").length} / 500`}><AppTextarea maxLength={500} rows={3} value={form.summary ?? ""} onChange={(e) => setValue("summary", e.target.value)} placeholder="اكتب تعريفاً جذاباً يظهر في بطاقات الموقع ومحركات البحث." className="resize-y rounded-xl" /></Field></div>
          </div>
        </section>

        <section className="rounded-3xl border bg-card p-5 shadow-sm sm:p-7">
          <SectionHeading icon={FileText} number="02" title="قصة المشروع" description="اشرح التحدي الذي واجهه العميل، وفكرة الحل، وأهم مراحل التنفيذ." />
          <Field label="التفاصيل الكاملة"><AppTextarea maxLength={30000} rows={8} value={form.description ?? ""} onChange={(e) => setValue("description", e.target.value)} placeholder="ما احتياج العميل؟ كيف صممتم الحل؟ ما المراحل أو الخصائص الأهم؟" className="resize-y rounded-xl leading-7" /></Field>
        </section>

        <section className="rounded-3xl border bg-card p-5 shadow-sm sm:p-7">
          <SectionHeading icon={Images} number="03" title="الصور والمعرض" description="اختر صورة غلاف بارزة، ثم أضف صوراً توضح تفاصيل العمل. تظهر معاينة كل الصور قبل الحفظ." />
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="space-y-3"><div className="flex items-center justify-between"><p className="text-sm font-bold">الصورة الرئيسية</p><span className="rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-bold text-primary">الغلاف</span></div>
              <label className="group relative flex aspect-[16/10] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed bg-muted/30 transition hover:border-primary/50 hover:bg-primary/5">
                {previewImage ? <ImagePreview source={previewImage} alt="معاينة الصورة الرئيسية" className="object-cover transition group-hover:scale-[1.02]" /> : <div className="px-5 text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary"><ImagePlus className="h-6 w-6" /></span><p className="mt-3 text-sm font-bold">ارفع صورة الغلاف</p><p className="mt-1 text-xs text-muted-foreground">PNG أو JPG أو WebP — حتى 10 MB</p></div>}
                {previewImage && <span className="absolute inset-x-3 bottom-3 flex items-center justify-center gap-2 rounded-xl bg-black/65 px-3 py-2.5 text-xs font-bold text-white opacity-0 backdrop-blur transition group-hover:opacity-100"><ImagePlus className="h-4 w-4" /> تغيير صورة الغلاف</span>}
                <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={(e) => setCover(e.target.files?.[0] ?? null)} className="sr-only" />
              </label>
              {previewImage && <button type="button" onClick={() => { setCover(null); setValue("cover_image", null); }} className="text-xs font-semibold text-destructive hover:underline">إزالة صورة الغلاف</button>}
            </div>

            <div className="space-y-3"><div className="flex items-center justify-between"><p className="text-sm font-bold">صور المعرض</p><span className="text-xs text-muted-foreground">{(form.gallery_images?.length ?? 0) + gallery.length} / 24</span></div>
              <label className="flex min-h-28 cursor-pointer items-center justify-center gap-3 rounded-2xl border border-dashed bg-muted/20 p-4 transition hover:border-primary/50 hover:bg-primary/5"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><Plus className="h-5 w-5" /></span><span><span className="block text-sm font-bold">إضافة صور للمعرض</span><span className="mt-1 block text-xs text-muted-foreground">يمكن تحديد أكثر من صورة</span></span><input type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={onGallerySelect} className="sr-only" /></label>
              {(form.gallery_images.length > 0 || gallery.length > 0) ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{form.gallery_images.map((image, index) => <div key={`saved-${image}-${index}`} className="group relative aspect-square overflow-hidden rounded-xl border bg-muted"><ImagePreview source={image} alt={`صورة محفوظة ${index + 1}`} className="object-cover" /><button type="button" onClick={() => setValue("gallery_images", form.gallery_images.filter((_, itemIndex) => itemIndex !== index))} aria-label="إزالة الصورة" className="absolute end-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-white opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100"><X className="h-4 w-4" /></button><span className="absolute bottom-2 start-2 rounded-md bg-background/85 px-2 py-1 text-[10px] font-bold">محفوظة</span></div>)}{gallery.map((file, index) => <div key={`${file.name}-${file.lastModified}-${index}`} className="group relative aspect-square overflow-hidden rounded-xl border bg-muted"><ImagePreview source={file} alt={`معاينة ${file.name}`} className="object-cover" /><button type="button" onClick={() => setGallery((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label="إزالة الصورة" className="absolute end-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-white"><X className="h-4 w-4" /></button><span className="absolute bottom-2 start-2 rounded-md bg-background/85 px-2 py-1 text-[10px] font-bold">جديدة</span></div>)}</div> : <div className="flex min-h-32 flex-col items-center justify-center rounded-2xl border border-dashed text-center"><Images className="h-7 w-7 text-muted-foreground/60" /><p className="mt-2 text-xs text-muted-foreground">ستظهر معاينة صور المشروع هنا</p></div>}
            </div>
          </div>
        </section>

        <section className="rounded-3xl border bg-card p-5 shadow-sm sm:p-7">
          <SectionHeading icon={BadgeCheck} number="04" title="النتائج والتقنيات" description="أبرز الأثر الذي حققه المشروع والأدوات التي بُني بها." />
          <div className="grid gap-4 lg:grid-cols-2"><ChipEditor label="إنجازات المشروع" description="اكتب كل نتيجة أو إنجاز منفرداً ثم أضفه للقائمة." icon={CheckCircle2} items={form.achievements ?? []} onChange={(items) => setValue("achievements", items)} placeholder="مثال: تقليل وقت التسجيل بنسبة 40%" maxItems={20} /><ChipEditor label="التقنيات المستخدمة" description="أضف لغات البرمجة والأدوات التي استخدمها الفريق." icon={Tag} items={form.technologies ?? []} onChange={(items) => setValue("technologies", items)} placeholder="مثال: Laravel" maxItems={30} /></div>
        </section>

        <section className="rounded-3xl border bg-card p-5 shadow-sm sm:p-7">
          <SectionHeading icon={UsersRound} number="05" title="فريق التنفيذ" description="أضف الأسماء والأدوار لتوضيح من شارك في إنجاز هذا المشروع." />
          <div className="space-y-3">{form.team_members.map((member, index) => <div key={`member-${index}`} className="grid gap-2 rounded-2xl border bg-background p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_44px]"><AppInput value={member.name} maxLength={180} onChange={(e) => setValue("team_members", form.team_members.map((item, itemIndex) => itemIndex === index ? { ...item, name: e.target.value } : item))} placeholder="اسم عضو الفريق" className="rounded-xl" /><AppInput value={member.role ?? ""} maxLength={180} onChange={(e) => setValue("team_members", form.team_members.map((item, itemIndex) => itemIndex === index ? { ...item, role: e.target.value || null } : item))} placeholder="الدور في المشروع" className="rounded-xl" /><AppButton type="button" variant="outline" aria-label="حذف عضو الفريق" onClick={() => setValue("team_members", form.team_members.filter((_, itemIndex) => itemIndex !== index))} className="rounded-xl text-destructive"><Trash2 className="h-4 w-4" /></AppButton></div>)}{form.team_members.length < 20 && <AppButton type="button" variant="outline" onClick={() => setValue("team_members", [...form.team_members, { name: "", role: null } as ProjectTeamMember])} className="w-full rounded-xl border-dashed"><Plus className="ms-2 h-4 w-4" /> إضافة عضو للفريق</AppButton>}</div>
        </section>

        <section className="rounded-3xl border bg-card p-5 shadow-sm sm:p-7">
          <SectionHeading icon={Rocket} number="06" title="النشر والترتيب" description="راجع حالة النشر وحدد موضع ظهور المشروع في قائمة الأعمال." />
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-muted/20 p-4"><label className="flex cursor-pointer items-center gap-3"><input type="checkbox" checked={form.is_published} onChange={(e) => setValue("is_published", e.target.checked)} className="h-4 w-4 accent-primary" /><span><span className="block text-sm font-bold">نشر المشروع على الموقع</span><span className="mt-1 block text-xs text-muted-foreground">المشاريع المنشورة تظهر في الصفحة الرئيسية ومعرض الأعمال.</span></span></label><label className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">ترتيب العرض<AppInput type="number" min="0" max="100000" value={form.sort_order} onChange={(e) => setValue("sort_order", Number(e.target.value))} className="h-9 w-24 rounded-lg text-center" /></label></div>
          <div className="mt-5 flex flex-wrap items-center justify-end gap-3">{editingId && <AppButton type="button" variant="outline" onClick={reset} className="rounded-xl">إلغاء التعديل</AppButton>}<AppButton type="submit" disabled={busy || !form.title.trim()} className="min-w-40 rounded-xl px-5">{busy ? <Loader2 className="ms-2 h-4 w-4 animate-spin" /> : <Check className="ms-2 h-4 w-4" />}{busy ? "جارٍ رفع الصور والحفظ..." : editingId ? "حفظ التعديلات" : "حفظ المشروع"}</AppButton></div>
        </section>
      </form>

      <aside className="space-y-4 xl:sticky xl:top-6">
        <section className="overflow-hidden rounded-3xl border bg-card shadow-sm"><div className="flex items-center justify-between border-b p-4"><div><p className="text-sm font-bold">معاينة مباشرة</p><p className="mt-1 text-[11px] text-muted-foreground">شكل البطاقة للزائر</p></div><Eye className="h-4 w-4 text-primary" /></div><div className="relative aspect-[16/10] bg-muted">{previewImage ? <ImagePreview source={previewImage} alt="معاينة بطاقة المشروع" className="object-cover" /> : <div className="flex h-full items-center justify-center bg-gradient-to-br from-primary/15 to-muted"><ImagePlus className="h-9 w-9 text-primary/50" /></div>}</div><div className="space-y-3 p-4"><span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-bold text-primary"><FolderKanban className="h-3 w-3" /> {form.client_name || "مشروع جديد"}</span><h3 className="text-lg font-black">{form.title || "عنوان المشروع"}</h3><p className="line-clamp-3 min-h-12 text-xs leading-6 text-muted-foreground">{form.summary || "ستظهر هنا النبذة المختصرة التي تكتبها عن المشروع."}</p>{(form.technologies ?? []).length > 0 && <div className="flex flex-wrap gap-1.5">{form.technologies.slice(0, 4).map((technology) => <span key={technology} className="rounded-lg bg-muted px-2 py-1 text-[10px] font-semibold">{technology}</span>)}</div>}<div className="flex items-center justify-between border-t pt-3 text-[11px]"><span className={`rounded-full px-2 py-1 font-bold ${form.is_published ? "bg-emerald-500/10 text-emerald-700" : "bg-muted text-muted-foreground"}`}>{form.is_published ? "جاهز للنشر" : "مسودة"}</span><span className="text-muted-foreground">{(form.gallery_images?.length ?? 0) + gallery.length} صور معرض</span></div></div></section>
        <div className="rounded-2xl border bg-primary/5 p-4"><div className="flex gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Sparkles className="h-4 w-4" /></span><div><p className="text-xs font-bold">نصيحة لمعرض أقوى</p><p className="mt-1 text-[11px] leading-5 text-muted-foreground">استخدم صورة غلاف واضحة، واكتب نتائج قابلة للقياس، وأضف التقنيات وفريق العمل لزيادة ثقة الزوار.</p></div></div></div>
      </aside>
    </div>

    <section className="space-y-4"><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-black">مشاريع المؤسسة</h2><p className="mt-1 text-sm text-muted-foreground">إدارة المسودات والأعمال المنشورة.</p></div><span className="rounded-full border bg-card px-3 py-1.5 text-xs font-bold">{projects.length} مشروع</span></div>{loading ? <div className="flex justify-center rounded-3xl border bg-card p-12"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div> : projects.length === 0 ? <div className="rounded-3xl border border-dashed bg-card p-12 text-center"><FolderKanban className="mx-auto h-10 w-10 text-muted-foreground" /><p className="mt-4 font-bold">ابدأ بإضافة أول مشروع</p><p className="mt-1 text-sm text-muted-foreground">بعد النشر سيظهر في معرض الأعمال على موقعك.</p></div> : <div className="grid gap-5 sm:grid-cols-2 2xl:grid-cols-3">{projects.map((project) => <article key={project.id} className="group overflow-hidden rounded-3xl border bg-card shadow-sm transition hover:-translate-y-1 hover:shadow-lg"><div className="relative aspect-[16/9] bg-muted">{project.cover_image ? <Image src={project.cover_image} alt={project.title} fill unoptimized className="object-cover transition duration-500 group-hover:scale-[1.03]" /> : <div className="flex h-full items-center justify-center"><FolderKanban className="h-10 w-10 text-muted-foreground" /></div>}<span className={`absolute start-3 top-3 rounded-full px-3 py-1 text-[10px] font-bold backdrop-blur ${project.is_published ? "bg-emerald-500/90 text-white" : "bg-background/90 text-foreground"}`}>{project.is_published ? "منشور" : "مسودة"}</span><span className="absolute end-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-[10px] font-bold text-white">{project.gallery_images.length} صور</span></div><div className="space-y-3 p-4"><div><h3 className="font-bold">{project.title}</h3><p className="mt-1 line-clamp-2 min-h-10 text-xs leading-5 text-muted-foreground">{project.summary || "لا توجد نبذة مختصرة."}</p></div><div className="flex items-center justify-between border-t pt-3"><a className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline" href={`${routes.publicProjects}/${project.slug}`} target="_blank" rel="noreferrer">معاينة الموقع <ArrowUpRight className="h-3.5 w-3.5" /></a><div className="flex gap-2"><AppButton size="sm" variant="outline" aria-label="تعديل المشروع" onClick={() => startEdit(project)} className="rounded-lg"><Pencil className="h-4 w-4" /></AppButton><AppButton size="sm" variant="outline" aria-label="حذف المشروع" onClick={() => void remove(project)} className="rounded-lg text-destructive hover:text-destructive"><Trash2 className="h-4 w-4" /></AppButton></div></div></div></article>)}</div>}</section>
  </main>;
}
