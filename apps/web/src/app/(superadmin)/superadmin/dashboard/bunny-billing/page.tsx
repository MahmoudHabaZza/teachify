"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CalendarDays, Clock3, Eye, HardDrive, Loader2, RefreshCw, Trash2, Video, Waves } from "lucide-react";
import SuperAdminGuard from "@/components/auth/SuperAdminGuard";
import { AppButton, AppPage, AppPageHeader } from "@/components/ui";
import platformApi from "@/services/api/platform-axios";
import { toast } from "sonner";

type Tenant = { id: number; name: string; status: string; videos: number };
type VideoRow = { asset_id: number; video_id: string; title: string; uploaded_at: string | null; views: number; watch_time_seconds: number; storage_bytes: number; duration_seconds: number; status: string | null; lifetime_views: number; delivery_bytes: number; delivery_amount_usd: number | null };
type Settlement = { id: number; date_from: string; date_to: string; views: number; amount: string; currency: string; settled_at: string };
type Overview = { period: { from: string; to: string }; summary: { views: number; amount: number | null; delivery_bytes: number | null; amount_currency: string; videos_on_page: number; videos_total: number; watch_time_seconds: number }; library_totals: { videos: number; storage_bytes: number; bandwidth_bytes: number; encoded_bytes: number }; delivery_billing: { available: boolean; reason: string | null; tier: string | null; price_per_gb: number | null; measured_from: string | null; measured_to: string | null; library_monthly_traffic_bytes: number | null; source: string }; videos: VideoRow[]; page: number; pages: number; settlement_blocked: boolean; settlements: Settlement[] };

const date = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
const start = new Date(); start.setUTCDate(start.getUTCDate() - 2);
const number = (value: number) => Number(value || 0).toLocaleString("ar-EG");
const money = (value: number | null | undefined, currency = "USD") => value == null ? "غير متاحة" : new Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 8 }).format(value);
const bytes = (value: number) => {
  if (!value) return "—";
  const units = ["بايت", "KB", "MB", "GB", "TB"];
  let size = value, unit = 0;
  while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit++; }
  return `${size.toLocaleString("ar-EG", { maximumFractionDigits: 2 })} ${units[unit]}`;
};
const duration = (value: number) => {
  const seconds = Math.max(0, Math.floor(value || 0));
  const hours = Math.floor(seconds / 3600), minutes = Math.floor((seconds % 3600) / 60), rest = seconds % 60;
  return hours ? `${hours} س ${minutes} د` : minutes ? `${minutes} د ${rest} ث` : `${rest} ث`;
};

export default function BunnyBillingPage() {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [from, setFrom] = useState(date(start));
  const [to, setTo] = useState(date(new Date()));
  const [page, setPage] = useState(1);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadingTenants, setLoadingTenants] = useState(false);

  async function loadTenants() {
    setLoadingTenants(true);
    try {
      const { data } = await platformApi.get<Tenant[]>("/bunny-center/billing/tenants");
      setTenants(data);
      setTenantId((current) => current || (data[0] ? String(data[0].id) : ""));
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || "تعذر تحميل قائمة المستأجرين");
    } finally { setLoadingTenants(false); }
  }

  async function loadOverview() {
    if (!tenantId || !from || !to) return;
    setBusy(true);
    try {
      const { data } = await platformApi.get<Overview>(`/bunny-center/billing/tenants/${tenantId}`, { params: { from, to, page, per_page: 25 } });
      setOverview(data);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || "تعذر جلب بيانات Bunny للفترة المحددة");
      setOverview(null);
    } finally { setBusy(false); }
  }

  useEffect(() => { void loadTenants(); }, []);
  useEffect(() => { void loadOverview(); }, [tenantId, from, to, page]);

  async function deleteVideo(video: VideoRow) {
    if (!tenantId || !window.confirm(`سيُحذف الفيديو نهائيًا من Bunny: ${video.title}. هل تريد المتابعة؟`)) return;
    try {
      await platformApi.delete(`/bunny-center/billing/tenants/${tenantId}/videos/${encodeURIComponent(video.video_id)}`);
      toast.success("تم حذف الفيديو من Bunny");
      await Promise.all([loadOverview(), loadTenants()]);
    } catch (error: any) { toast.error(error?.response?.data?.message || "تعذر حذف الفيديو"); }
  }

  const selected = tenants.find((tenant) => String(tenant.id) === tenantId);
  const library = overview?.library_totals;

  return <SuperAdminGuard><AppPage maxWidth="full">
    <AppPageHeader title="محاسبة Bunny" description="تفاصيل استخدام فيديوهات كل مستأجر، مع فصل بيانات Bunny الفعلية عن أي مبالغ لا يمكن نسبتها بدقة." actions={<AppButton variant="outline" size="sm" onClick={() => { void loadTenants(); void loadOverview(); }}><RefreshCw className="h-4 w-4"/>تحديث البيانات</AppButton>} />
    <div className="space-y-5">
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="grid gap-4 md:grid-cols-4">
          <label className="space-y-1.5 text-sm"><span className="text-muted-foreground">المستأجر</span><select value={tenantId} onChange={(event) => { setTenantId(event.target.value); setPage(1); }} className="h-10 w-full rounded-lg border border-input bg-background px-3" disabled={loadingTenants}><option value="">{loadingTenants ? "جارٍ التحميل…" : "اختر مستأجرًا"}</option>{tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name} ({number(tenant.videos)} فيديو)</option>)}</select></label>
          <label className="space-y-1.5 text-sm"><span className="text-muted-foreground">من (UTC)</span><input type="date" value={from} max={to} onChange={(event) => { setFrom(event.target.value); setPage(1); }} className="h-10 w-full rounded-lg border border-input bg-background px-3"/></label>
          <label className="space-y-1.5 text-sm"><span className="text-muted-foreground">إلى (UTC)</span><input type="date" value={to} min={from} max={date(new Date())} onChange={(event) => { setTo(event.target.value); setPage(1); }} className="h-10 w-full rounded-lg border border-input bg-background px-3"/></label>
          <div className="flex items-end"><AppButton variant="outline" className="w-full" onClick={() => void loadOverview()} disabled={busy || !tenantId}><CalendarDays className="h-4 w-4"/>تطبيق الفترة</AppButton></div>
        </div>
      </section>

      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-foreground">
        <div className="flex items-start gap-3"><AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600"/><p><strong>التكلفة المعروضة أدناه هي تكلفة توصيل الفيديو المقاسة من سجلات Bunny.</strong> لا تشمل التخزين أو الترميز المدفوع أو الترجمة أو DRM. يحتفظ Bunny بسجلات التوصيل لآخر 3 أيام فقط؛ لذلك لن تظهر كلفة حقيقية لفترة أقدم، ولن يتم تقديرها.</p></div>
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between"><h2 className="font-semibold">بيانات المكتبة المشتركة</h2><span className="text-xs text-muted-foreground">إجمالي الحساب، وليس استهلاك المستأجر المحدد</span></div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Metric icon={Video} label="فيديوهات المكتبة" value={library ? number(library.videos) : "—"}/>
          <Metric icon={HardDrive} label="التخزين الحالي" value={library ? bytes(library.storage_bytes) : "—"}/>
          <Metric icon={Waves} label="الباندويث المسجل بالمكتبة" value={library ? bytes(library.bandwidth_bytes) : "—"}/>
          <Metric icon={HardDrive} label="الحجم المشفّر" value={library ? bytes(library.encoded_bytes) : "—"}/>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between"><h2 className="font-semibold">ملخص {selected?.name ? `مستأجر ${selected.name}` : "المستأجر"}</h2><span className="text-xs text-muted-foreground">{from} — {to} · UTC</span></div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Metric icon={Video} label="فيديوهات مسجلة للمستأجر" value={overview ? number(overview.summary.videos_total) : number(selected?.videos ?? 0)}/>
          <Metric icon={Eye} label="مشاهدات الفيديوهات في هذه الصفحة" value={overview ? number(overview.summary.views) : "—"}/>
          <Metric icon={Clock3} label="وقت المشاهدة في هذه الصفحة" value={overview ? duration(overview.summary.watch_time_seconds) : "—"}/>
          <Metric icon={HardDrive} label="تكلفة التوصيل المقاسة لهذا المستأجر" value={overview ? money(overview.summary.amount, overview.summary.amount_currency) : "—"}/>
        </div>
      </section>

      {overview && <section className={`rounded-2xl border p-4 text-sm ${overview.delivery_billing.available ? "border-emerald-500/30 bg-emerald-500/5" : "border-amber-500/30 bg-amber-500/5"}`}>
        <p className="font-semibold">{overview.delivery_billing.available ? "قياس Bunny الفعلي" : "تعذر إظهار تكلفة فعلية لهذه الفترة"}</p>
        <p className="mt-1 text-muted-foreground">{overview.delivery_billing.available
          ? `تم جمع ${bytes(overview.summary.delivery_bytes ?? 0)} من سجلات Bunny خلال ${overview.delivery_billing.measured_from} إلى ${overview.delivery_billing.measured_to}. تعريفة ${overview.delivery_billing.tier === "volume" ? "Volume" : "Standard"} المسجلة: ${overview.delivery_billing.price_per_gb} لكل GB.`
          : overview.delivery_billing.reason}</p>
        {overview.delivery_billing.available && <p className="mt-1 text-muted-foreground">هذا مبلغ توصيل الفيديوهات فقط، وليس إجمالي فاتورة Bunny. تسوية الفترة الكاملة تظل متوقفة لأن تكاليف الخدمات الأخرى لا يمكن نسبتها للـ tenant من المكتبة المشتركة.</p>}
      </section>}

      <section className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-4"><h2 className="font-semibold">فيديوهات المستأجر</h2><span className="text-xs text-muted-foreground">المشاهدات ووقت المشاهدة للفترة · التخزين والحالة حاليان من Bunny</span></div>
        {busy ? <div className="flex h-40 items-center justify-center text-muted-foreground"><Loader2 className="me-2 h-5 w-5 animate-spin"/>جارٍ جلب تفاصيل الفيديوهات من Bunny…</div> : <div className="overflow-x-auto"><table className="w-full min-w-[1180px] text-sm"><thead className="bg-muted/40 text-xs text-muted-foreground"><tr><th className="p-3 text-start">الفيديو</th><th className="p-3 text-start">تاريخ الرفع</th><th className="p-3 text-end">مشاهدات الفترة</th><th className="p-3 text-end">وقت المشاهدة</th><th className="p-3 text-end">مشاهدات إجمالية</th><th className="p-3 text-end">التخزين الحالي</th><th className="p-3 text-end">المدة</th><th className="p-3 text-center">الحالة</th><th className="p-3 text-end">بايت التوصيل</th><th className="p-3 text-end">تكلفة التوصيل</th><th className="p-3 text-end">إجراء</th></tr></thead><tbody>{overview?.videos.map((video) => <tr key={video.asset_id} className="border-t border-border/70"><td className="max-w-[260px] p-3"><div className="truncate font-medium" title={video.title}>{video.title}</div><div className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground" title={video.video_id}>{video.video_id}</div></td><td className="p-3 text-muted-foreground">{video.uploaded_at ? new Date(video.uploaded_at).toLocaleDateString("ar-EG", { timeZone: "UTC" }) : "—"}</td><td className="p-3 text-end tabular-nums">{number(video.views)}</td><td className="p-3 text-end tabular-nums">{duration(video.watch_time_seconds)}</td><td className="p-3 text-end tabular-nums">{number(video.lifetime_views)}</td><td className="p-3 text-end tabular-nums">{bytes(video.storage_bytes)}</td><td className="p-3 text-end tabular-nums">{duration(video.duration_seconds)}</td><td className="p-3 text-center"><span className="rounded-full bg-muted px-2 py-1 text-xs">{video.status ?? "—"}</span></td><td className="p-3 text-end tabular-nums">{overview.delivery_billing.available ? bytes(video.delivery_bytes) : "—"}</td><td className="p-3 text-end tabular-nums">{money(video.delivery_amount_usd)}</td><td className="p-3 text-end"><button onClick={() => void deleteVideo(video)} className="rounded-md p-2 text-destructive hover:bg-destructive/10" aria-label="حذف الفيديو"><Trash2 className="h-4 w-4"/></button></td></tr>)}</tbody></table>{!overview?.videos.length && <p className="p-8 text-center text-muted-foreground">لا توجد فيديوهات مسجلة لهذا المستأجر.</p>}</div>}
        <div className="flex items-center justify-between border-t border-border p-3"><span className="text-xs text-muted-foreground">صفحة {number(overview?.page ?? 1)} من {number(overview?.pages ?? 1)} · إجمالي {number(overview?.summary.videos_total ?? selected?.videos ?? 0)} فيديو</span><div className="flex gap-2"><AppButton variant="outline" size="sm" disabled={page <= 1 || busy} onClick={() => setPage((value) => value - 1)}>السابق</AppButton><AppButton variant="outline" size="sm" disabled={page >= (overview?.pages ?? 1) || busy} onClick={() => setPage((value) => value + 1)}>التالي</AppButton></div></div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5"><h2 className="mb-2 font-semibold">تسوية الحساب</h2><p className="text-sm text-muted-foreground">تسجيل تسوية مالية متوقف إلى أن تتوفر فاتورة فعلية أو بيانات باندويث قابلة للتقسيم لكل مستأجر. مشاهدات الفيديو وحدها لا تكفي لاستخراج تكلفة Bunny بدقة.</p></section>
    </div>
  </AppPage></SuperAdminGuard>;
}

function Metric({ icon: Icon, label, value }: { icon: typeof Video; label: string; value: string | number }) {
  return <div className="rounded-xl border border-border bg-card p-4"><div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground"><Icon className="h-4 w-4 text-primary"/>{label}</div><div className="text-xl font-semibold tabular-nums">{typeof value === "number" ? number(value) : value}</div></div>;
}
