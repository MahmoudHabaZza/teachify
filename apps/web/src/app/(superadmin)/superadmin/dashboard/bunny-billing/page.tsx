"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CalendarDays, Eye, Loader2, RefreshCw, Trash2, Video } from "lucide-react";
import SuperAdminGuard from "@/components/auth/SuperAdminGuard";
import { AppButton, AppPage, AppPageHeader } from "@/components/ui";
import platformApi from "@/services/api/platform-axios";
import { toast } from "sonner";

type Tenant = { id: number; name: string; status: string; videos: number };
type VideoRow = { asset_id: number; video_id: string; title: string; uploaded_at: string | null; views: number; amount: null };
type Settlement = { id: number; date_from: string; date_to: string; views: number; amount: string; currency: string; settled_at: string };
type Overview = { period: { from: string; to: string }; summary: { views: number; amount: null; videos_on_page: number; videos_total: number }; videos: VideoRow[]; page: number; pages: number; settlement_blocked: boolean; settlements: Settlement[] };

// These filters are sent to Bunny as UTC calendar days, so derive their values
// from UTC rather than the browser's local timezone (Cairo can be a day ahead).
const date = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
const start = new Date(); start.setUTCDate(start.getUTCDate() - 30);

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

      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-foreground">
        <div className="flex items-start gap-3"><AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600"/><p><strong>تكلفة Bunny الفعلية لكل تينانت غير متاحة من الربط الحالي.</strong> حساب Bunny مشترك، وواجهات Stream المستخدمة تعرض المشاهدات ووقت المشاهدة ولا تعرض الباندويث المفوتر أو الفاتورة موزعة حسب الفيديو. لذلك لن نحسب مبلغًا من تعريفة مشاهدة يدوية أو نقدمه على أنه فاتورة Bunny.</p></div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2"><Metric icon={Video} label="فيديوهات التينانت" value={overview?.summary.videos_total ?? selected?.videos ?? 0}/><Metric icon={Eye} label="مشاهدات الفترة" value={overview?.summary.views ?? 0}/></div>

      <section className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border p-4"><h2 className="font-semibold">فيديوهات التينانت</h2><span className="text-xs text-muted-foreground">إحصائيات Bunny حسب توقيت UTC · آخر 12 شهرًا</span></div>
        {busy ? <div className="flex h-40 items-center justify-center text-muted-foreground"><Loader2 className="me-2 h-5 w-5 animate-spin"/>جارٍ جلب إحصائيات Bunny</div> : <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-sm"><thead className="bg-muted/40 text-xs text-muted-foreground"><tr><th className="p-3 text-start">الفيديو</th><th className="p-3 text-start">تاريخ الرفع</th><th className="p-3 text-end">مشاهدات الفترة</th><th className="p-3 text-end">تكلفة Bunny</th><th className="p-3 text-end">إجراء</th></tr></thead><tbody>{overview?.videos.map((video) => <tr key={video.asset_id} className="border-t border-border/70"><td className="max-w-[320px] truncate p-3 font-medium" title={video.video_id}>{video.title}</td><td className="p-3 text-muted-foreground">{video.uploaded_at ? new Date(video.uploaded_at).toLocaleDateString("ar-EG") : "—"}</td><td className="p-3 text-end tabular-nums">{video.views.toLocaleString("ar-EG")}</td><td className="p-3 text-end text-muted-foreground">غير متاحة</td><td className="p-3 text-end"><button onClick={() => void deleteVideo(video)} className="rounded-md p-2 text-destructive hover:bg-destructive/10" aria-label="حذف الفيديو"><Trash2 className="h-4 w-4"/></button></td></tr>)}</tbody></table>{!overview?.videos.length && <p className="p-8 text-center text-muted-foreground">لا توجد فيديوهات مسجلة لهذا التينانت.</p>}</div>}
        <div className="flex items-center justify-between border-t border-border p-3"><span className="text-xs text-muted-foreground">صفحة {overview?.page ?? 1} من {overview?.pages ?? 1}</span><div className="flex gap-2"><AppButton variant="outline" size="sm" disabled={page <= 1 || busy} onClick={() => setPage((value) => value - 1)}>السابق</AppButton><AppButton variant="outline" size="sm" disabled={page >= (overview?.pages ?? 1) || busy} onClick={() => setPage((value) => value + 1)}>التالي</AppButton></div></div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5"><h2 className="mb-2 font-semibold">التسوية</h2><p className="text-sm text-muted-foreground">تسجيل التسوية المالية متوقف حتى يتوفر مصدر الفاتورة الفعلية أو استهلاك الباندويث المفوتر لكل تينانت. سجل المشاهدات وحده لا يكفي لحساب رسوم Bunny بدقة.</p></section>
    </div>
  </AppPage></SuperAdminGuard>;
}

function Metric({ icon: Icon, label, value }: { icon: typeof Video; label: string; value: string | number }) {
  return <div className="rounded-xl border border-border bg-card p-4"><div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground"><Icon className="h-4 w-4 text-primary"/>{label}</div><div className="text-xl font-semibold tabular-nums">{typeof value === "number" ? value.toLocaleString("ar-EG") : value}</div></div>;
}
