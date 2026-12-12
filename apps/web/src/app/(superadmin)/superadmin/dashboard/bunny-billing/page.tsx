"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CalendarDays, Eye, Loader2, RefreshCw, Trash2, Video } from "lucide-react";
import SuperAdminGuard from "@/components/auth/SuperAdminGuard";
import { AppButton, AppPage, AppPageHeader } from "@/components/ui";
import platformApi from "@/services/api/platform-axios";
import { toast } from "sonner";

type Tenant = { id: number; name: string; status: string; videos: number };
type VideoRow = { asset_id: number; video_id: string; title: string; uploaded_at: string | null; views: number; bandwidth_bytes: number | null; amount: number | null; available_amount: number | null };
type Settlement = { id: number; date_from: string; date_to: string; views: number; amount: string; currency: string; settled_at: string };
type Overview = { tenant: { id: number; name: string }; period: { from: string; to: string }; summary: { views: number; bandwidth_bytes: number | null; amount: number | null; available_amount: number | null; videos_on_page: number; videos_total: number }; videos: VideoRow[]; video_delivery_logs: { available: boolean; complete: boolean; covers_period: boolean; from: string | null; to: string | null; rate_per_gb: number | null }; page: number; pages: number; settlement_blocked: boolean; settlements: Settlement[] };

// These filters are sent to Bunny as UTC calendar days, so derive their values
// from UTC rather than the browser's local timezone (Cairo can be a day ahead).
const date = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
const start = new Date(); start.setUTCDate(start.getUTCDate() - 2);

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
      toast.error(error?.message || "تعذر تحميل قائمة التينانتس");
    } finally { setLoadingTenants(false); }
  }

  async function loadOverview() {
    if (!tenantId || !from || !to) return;
    setBusy(true);
    try {
      const { data } = await platformApi.get<Overview>(`/bunny-center/billing/tenants/${tenantId}`, { params: { from, to, page, per_page: 25 } });
      setOverview(data);
    } catch (error: any) {
      toast.error(error?.message || "تعذر جلب إحصائيات Bunny للفترة");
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

  return <SuperAdminGuard><AppPage maxWidth="full">
    <AppPageHeader title="محاسبة Bunny" description="مشاهدات فيديوهات كل تينانت في الفترة المحددة، مباشرة من إحصائيات Bunny Stream." actions={<AppButton variant="outline" size="sm" onClick={() => { void loadTenants(); void loadOverview(); }}><RefreshCw className="h-4 w-4"/>تحديث</AppButton>} />
    <div className="space-y-5">
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="grid gap-4 md:grid-cols-4">
          <label className="space-y-1.5 text-sm"><span className="text-muted-foreground">التينانت</span><select value={tenantId} onChange={(event) => { setTenantId(event.target.value); setPage(1); }} className="h-10 w-full rounded-lg border border-input bg-background px-3" disabled={loadingTenants}><option value="">{loadingTenants ? "جارٍ التحميل…" : "اختر تينانت"}</option>{tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name} ({tenant.videos} فيديو)</option>)}</select></label>
          <label className="space-y-1.5 text-sm"><span className="text-muted-foreground">من (UTC)</span><input type="date" value={from} max={to} onChange={(event) => { setFrom(event.target.value); setPage(1); }} className="h-10 w-full rounded-lg border border-input bg-background px-3"/></label>
          <label className="space-y-1.5 text-sm"><span className="text-muted-foreground">إلى (UTC)</span><input type="date" value={to} min={from} max={date(new Date())} onChange={(event) => { setTo(event.target.value); setPage(1); }} className="h-10 w-full rounded-lg border border-input bg-background px-3"/></label>
          <div className="flex items-end"><AppButton variant="outline" className="w-full" onClick={() => void loadOverview()} disabled={busy || !tenantId}><CalendarDays className="h-4 w-4"/>عرض الفترة</AppButton></div>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric icon={RefreshCw} label={`تكلفة ${selected?.name ?? "التينانت"} للفترة المحددة`} value={money(overview?.summary.amount ?? undefined)}/>
        <Metric icon={Video} label="استهلاك فيديوهات التينانت" value={bytes(overview?.summary.bandwidth_bytes ?? undefined)}/>
        <Metric icon={Eye} label="مشاهدات فيديوهات التينانت بالفترة" value={overview?.summary.views ?? 0}/>
        <Metric icon={Video} label="فيديوهات التينانت" value={overview?.summary.videos_total ?? selected?.videos ?? 0}/>
      </div>

      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-foreground">
        <div className="flex items-start gap-3"><AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600"/><p><strong>حساب كل Tenant مستقل حسب فيديوهاته.</strong> المشاهدات وإجمالي الباندويث والتكلفة هنا تخص {selected?.name ?? "التينانت المحدد"} وحده، ولا تشمل بقية المنصات. {overview?.video_delivery_logs?.covers_period ? `تكلفة الفترة ${from} إلى ${to} موزعة على فيديوهاته من سجل CDN ومعدل Bunny الفعلي (${money(overview.video_delivery_logs.rate_per_gb ?? undefined)} لكل GB).` : overview?.video_delivery_logs?.from ? `السجلات المتاحة تغطي ${new Date(overview.video_delivery_logs.from).toLocaleDateString("ar-EG")} إلى ${new Date(overview.video_delivery_logs.to!).toLocaleDateString("ar-EG")} فقط؛ تكلفة هذا الجزء لهذا التينانت ${money(overview.summary.available_amount ?? undefined)}. لا تتوفر لدى Bunny سجلات تفصيلية لباقي الفترة المختارة، لذلك لن أظهرها كفاتورة كاملة.` : "لم تتوفر سجلات CDN التفصيلية للفترة المختارة لحساب تكلفة هذا التينانت."} تكلفة كل فيديو محسوبة من حجم البيانات المسجل لمعرّفه ومعدل سعر الباندويث الفعلي، ولا تمثل بند فاتورة مستقل صادر من Bunny.</p></div>
      </div>

      <section className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border p-4"><h2 className="font-semibold">فيديوهات التينانت</h2><span className="text-xs text-muted-foreground">المشاهدات للفترة المحددة · تكلفة الباندويث من سجلات Bunny المتاحة لآخر 3 أيام</span></div>
        {busy ? <div className="flex h-40 items-center justify-center text-muted-foreground"><Loader2 className="me-2 h-5 w-5 animate-spin"/>جارٍ جلب إحصائيات Bunny</div> : <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-sm"><thead className="bg-muted/40 text-xs text-muted-foreground"><tr><th className="p-3 text-start">الفيديو</th><th className="p-3 text-start">تاريخ الرفع</th><th className="p-3 text-end">مشاهدات الفترة</th><th className="p-3 text-end">باندويث مسجل</th><th className="p-3 text-end">تكلفة الباندويث</th><th className="p-3 text-end">إجراء</th></tr></thead><tbody>{overview?.videos.map((video) => <tr key={video.asset_id} className="border-t border-border/70"><td className="max-w-[280px] truncate p-3 font-medium" title={video.video_id}>{video.title}</td><td className="p-3 text-muted-foreground">{video.uploaded_at ? new Date(video.uploaded_at).toLocaleDateString("ar-EG") : "—"}</td><td className="p-3 text-end tabular-nums">{video.views.toLocaleString("ar-EG")}</td><td className="p-3 text-end tabular-nums">{video.bandwidth_bytes == null ? "غير متاح" : bytes(video.bandwidth_bytes)}</td><td className="p-3 text-end tabular-nums">{video.amount == null && video.available_amount == null ? "غير متاحة" : money(video.amount ?? video.available_amount ?? undefined)}</td><td className="p-3 text-end"><button onClick={() => void deleteVideo(video)} className="rounded-md p-2 text-destructive hover:bg-destructive/10" aria-label="حذف الفيديو"><Trash2 className="h-4 w-4"/></button></td></tr>)}</tbody></table>{!overview?.videos.length && <p className="p-8 text-center text-muted-foreground">لا توجد فيديوهات مسجلة لهذا التينانت.</p>}
          {overview?.video_delivery_logs?.from && <p className="px-4 pb-3 text-xs text-muted-foreground">تغطية سجلات الباندويث: من {new Date(overview.video_delivery_logs.from).toLocaleString("ar-EG")} إلى {new Date(overview.video_delivery_logs.to!).toLocaleString("ar-EG")}. تُحسب تكلفة الفيديو من البايتات التي سجلها Bunny مضروبة في متوسط سعر البايت الفعلي لمنطقة البث هذا الشهر. Bunny يحتفظ بالسجلات التفصيلية لمدة 3 أيام فقط.</p>}
        </div>}
        <div className="flex items-center justify-between border-t border-border p-3"><span className="text-xs text-muted-foreground">صفحة {overview?.page ?? 1} من {overview?.pages ?? 1}</span><div className="flex gap-2"><AppButton variant="outline" size="sm" disabled={page <= 1 || busy} onClick={() => setPage((value) => value - 1)}>السابق</AppButton><AppButton variant="outline" size="sm" disabled={page >= (overview?.pages ?? 1) || busy} onClick={() => setPage((value) => value + 1)}>التالي</AppButton></div></div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5"><h2 className="mb-2 font-semibold">التسوية</h2><p className="text-sm text-muted-foreground">تسجيل التسوية المالية متوقف حتى يتوفر مصدر الفاتورة الفعلية أو استهلاك الباندويث المفوتر لكل تينانت. سجل المشاهدات وحده لا يكفي لحساب رسوم Bunny بدقة.</p></section>
    </div>
  </AppPage></SuperAdminGuard>;
}

function Metric({ icon: Icon, label, value }: { icon: typeof Video; label: string; value: string | number }) {
  return <div className="rounded-xl border border-border bg-card p-4"><div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground"><Icon className="h-4 w-4 text-primary"/>{label}</div><div className="text-xl font-semibold tabular-nums">{typeof value === "number" ? value.toLocaleString("ar-EG") : value}</div></div>;
}

function money(value?: number) { return value == null ? "—" : new Intl.NumberFormat("ar-EG", { style: "currency", currency: "USD", maximumFractionDigits: 4 }).format(value); }
function bytes(value?: number) { return value == null ? "—" : `${new Intl.NumberFormat("ar-EG", { maximumFractionDigits: 3 }).format(value / 1_000_000_000)} GB`; }
