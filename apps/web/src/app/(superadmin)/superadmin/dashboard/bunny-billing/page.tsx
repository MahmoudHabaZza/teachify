"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, CircleDollarSign, Eye, Loader2, RefreshCw, Trash2, Video } from "lucide-react";
import SuperAdminGuard from "@/components/auth/SuperAdminGuard";
import { AppButton, AppPage, AppPageHeader } from "@/components/ui";
import platformApi from "@/services/api/platform-axios";
import { toast } from "sonner";

type Tenant = { id: number; name: string; videos: number; price_per_1000_views: number; currency: string };
type VideoRow = { asset_id: number; video_id: string; title: string; uploaded_at: string | null; views: number };
type Settlement = { id: number; date_from: string; date_to: string; views: number; amount: string; currency: string; settled_at: string };
type SettlementItem = { bunny_video_id: string; title: string; views: number; amount: string };
type Overview = { period: { from: string; to: string }; rate: { price_per_1000_views: number; currency: string }; summary: { views: number; amount: number; videos_on_page: number; videos_total: number }; videos: VideoRow[]; page: number; pages: number; settlement_blocked: boolean; settlements: Settlement[] };

const date = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const monthAgo = new Date(); monthAgo.setDate(monthAgo.getDate() - 30);

export default function BunnyBillingPage() {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [from, setFrom] = useState(date(monthAgo));
  const [to, setTo] = useState(date(new Date()));
  const [page, setPage] = useState(1);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [busy, setBusy] = useState(false);
  const [rate, setRate] = useState("0");
  const [saving, setSaving] = useState(false);
  const [currency, setCurrency] = useState("EGP");
  const [expandedSettlement, setExpandedSettlement] = useState<number | null>(null);
  const [settlementItems, setSettlementItems] = useState<SettlementItem[]>([]);
  const selected = useMemo(() => tenants.find((t) => String(t.id) === tenantId), [tenants, tenantId]);

  async function loadTenants() {
    try {
      const { data } = await platformApi.get<Tenant[]>("/platform/bunny-center/billing/tenants");
      setTenants(data);
      if (!tenantId && data[0]) setTenantId(String(data[0].id));
    } catch { toast.error("تعذر تحميل قائمة التينانتس"); }
  }
  async function loadOverview() {
    if (!tenantId || !from || !to) return;
    setBusy(true);
    try {
      const { data } = await platformApi.get<Overview>(`/platform/bunny-center/billing/tenants/${tenantId}`, { params: { from, to, page, per_page: 25 } });
      setOverview(data); setRate(String(data.rate.price_per_1000_views)); setCurrency(data.rate.currency);
    } catch (e: any) { toast.error(e?.response?.data?.message || "تعذر جلب إحصائيات Bunny للفترة"); setOverview(null); }
    finally { setBusy(false); }
  }
  useEffect(() => { void loadTenants(); }, []);
  useEffect(() => { void loadOverview(); }, [tenantId, from, to, page]);

  async function saveRate() {
    if (!tenantId) return;
    setSaving(true);
    try {
      await platformApi.put(`/platform/bunny-center/billing/tenants/${tenantId}/rate`, { price_per_1000_views: Number(rate), currency });
      toast.success("تم حفظ سعر المشاهدة"); await Promise.all([loadTenants(), loadOverview()]);
    } catch (e: any) { toast.error(e?.response?.data?.message || "تعذر حفظ السعر"); }
    finally { setSaving(false); }
  }
  async function settle() {
    if (!tenantId || !overview) return;
    if (!window.confirm(`تأكيد جلب لقطة نهائية من Bunny وتسوية ${selected?.name} عن الفترة ${from} إلى ${to}؟ لن يمكن تسوية أي فترة متداخلة بعد ذلك.`)) return;
    setSaving(true);
    try {
      const { data } = await platformApi.post(`/platform/bunny-center/billing/tenants/${tenantId}/settlements`, { from, to });
      toast.success(`تمت التسوية: ${Number(data.amount).toFixed(2)} ${data.currency}`); await loadOverview();
    } catch (e: any) { toast.error(e?.response?.data?.message || "فشلت التسوية؛ لم يتم إنشاء فاتورة"); }
    finally { setSaving(false); }
  }
  async function deleteVideo(video: VideoRow) {
    if (!tenantId || !window.confirm(`سيُحذف الفيديو نهائيًا من Bunny: ${video.title}. هل تريد المتابعة؟`)) return;
    try {
      await platformApi.delete(`/platform/bunny-center/billing/tenants/${tenantId}/videos/${encodeURIComponent(video.video_id)}`);
      toast.success("تم حذف الفيديو من Bunny"); await loadOverview(); await loadTenants();
    } catch (e: any) { toast.error(e?.response?.data?.message || "تعذر حذف الفيديو"); }
  }
  async function showSettlementItems(id: number) {
    if (expandedSettlement === id) { setExpandedSettlement(null); return; }
    try {
      const { data } = await platformApi.get<SettlementItem[]>(`/platform/bunny-center/billing/tenants/${tenantId}/settlements/${id}`);
      setSettlementItems(data); setExpandedSettlement(id);
    } catch (e: any) { toast.error(e?.response?.data?.message || "تعذر تحميل تفاصيل التسوية"); }
  }

  return <SuperAdminGuard><AppPage maxWidth="full">
    <AppPageHeader title="محاسبة Bunny" description="مشاهدات الفيديوهات وأسعارها وتسويات كل تينانت اعتمادًا على إحصائيات Bunny Stream." actions={<AppButton variant="outline" size="sm" onClick={() => { void loadTenants(); void loadOverview(); }}><RefreshCw className="h-4 w-4"/>تحديث</AppButton>} />
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(300px,.8fr)]">
      <section className="space-y-5">
        <div className="rounded-2xl border border-border bg-card p-4 sm:p-5"><div className="grid gap-4 md:grid-cols-4">
          <label className="space-y-1.5 text-sm"><span className="text-muted-foreground">التينانت</span><select value={tenantId} onChange={(e) => { setTenantId(e.target.value); setPage(1); }} className="h-10 w-full rounded-lg border border-input bg-background px-3">{tenants.map(t => <option key={t.id} value={t.id}>{t.name} ({t.videos} فيديو)</option>)}</select></label>
          <label className="space-y-1.5 text-sm"><span className="text-muted-foreground">من (UTC)</span><input type="date" value={from} max={to} onChange={e => {setFrom(e.target.value);setPage(1)}} className="h-10 w-full rounded-lg border border-input bg-background px-3"/></label>
          <label className="space-y-1.5 text-sm"><span className="text-muted-foreground">إلى (UTC)</span><input type="date" value={to} min={from} onChange={e => {setTo(e.target.value);setPage(1)}} className="h-10 w-full rounded-lg border border-input bg-background px-3"/></label>
          <div className="flex items-end"><AppButton variant="outline" className="w-full" onClick={() => void loadOverview()} disabled={busy}><CalendarDays className="h-4 w-4"/>احتساب الفترة</AppButton></div>
        </div><p className="mt-3 text-xs text-muted-foreground">تُحسب المشاهدات حسب توقيت UTC من Bunny. سجل إحصائيات Bunny متاح لآخر 12 شهرًا.</p></div>
        <div className="grid gap-3 sm:grid-cols-3"><Metric icon={Video} label="فيديوهات التينانت" value={overview?.summary.videos_total ?? selected?.videos ?? 0}/><Metric icon={Eye} label="مشاهدات الفيديوهات في الصفحة" value={overview?.summary.views ?? 0}/><Metric icon={CircleDollarSign} label="قيمة الصفحة التقديرية" value={`${(overview?.summary.amount ?? 0).toFixed(2)} ${currency}`}/></div>
        <div className="overflow-hidden rounded-2xl border border-border bg-card"><div className="flex items-center justify-between border-b border-border p-4"><h2 className="font-semibold">فيديوهات التينانت</h2><span className="text-xs text-muted-foreground">المبلغ = المشاهدات × السعر ÷ 1000</span></div>
          {busy ? <div className="flex h-40 items-center justify-center text-muted-foreground"><Loader2 className="me-2 h-5 w-5 animate-spin"/>جارٍ جلب إحصائيات Bunny</div> : <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-sm"><thead className="bg-muted/40 text-xs text-muted-foreground"><tr><th className="p-3 text-start">الفيديو</th><th className="p-3 text-start">تاريخ الرفع</th><th className="p-3 text-end">مشاهدات الفترة</th><th className="p-3 text-end">المبلغ</th><th className="p-3 text-end">إجراء</th></tr></thead><tbody>{overview?.videos.map(v=><tr key={v.asset_id} className="border-t border-border/70"><td className="max-w-[280px] truncate p-3 font-medium" title={v.video_id}>{v.title}</td><td className="p-3 text-muted-foreground">{v.uploaded_at ? new Date(v.uploaded_at).toLocaleDateString("ar-EG") : "—"}</td><td className="p-3 text-end tabular-nums">{v.views.toLocaleString("ar-EG")}</td><td className="p-3 text-end tabular-nums">{((overview.rate.price_per_1000_views * v.views) / 1000).toFixed(2)} {currency}</td><td className="p-3 text-end"><button onClick={()=>void deleteVideo(v)} className="rounded-md p-2 text-destructive hover:bg-destructive/10" aria-label="حذف الفيديو"><Trash2 className="h-4 w-4"/></button></td></tr>)}</tbody></table>{!overview?.videos.length && <p className="p-8 text-center text-muted-foreground">لا توجد فيديوهات مسجلة لهذا التينانت.</p>}</div>}
          <div className="flex items-center justify-between border-t border-border p-3"><span className="text-xs text-muted-foreground">صفحة {overview?.page ?? 1} من {overview?.pages ?? 1}</span><div className="flex gap-2"><AppButton variant="outline" size="sm" disabled={page <= 1 || busy} onClick={()=>setPage(p=>p-1)}><ChevronRight className="h-4 w-4"/>السابق</AppButton><AppButton variant="outline" size="sm" disabled={page >= (overview?.pages ?? 1) || busy} onClick={()=>setPage(p=>p+1)}>التالي<ChevronLeft className="h-4 w-4"/></AppButton></div></div>
        </div>
      </section>
      <aside className="space-y-5">
        <section className="rounded-2xl border border-border bg-card p-5"><h2 className="mb-4 font-semibold">تعريفة المحاسبة</h2><p className="mb-4 text-sm text-muted-foreground">حدد السعر المتفق عليه مع التينانت. صفر يعني أن المحاسبة غير مفعلة.</p><label className="mb-3 block space-y-1.5 text-sm"><span className="text-muted-foreground">السعر لكل 1000 مشاهدة</span><input type="number" min="0" step="0.000001" value={rate} onChange={e=>setRate(e.target.value)} className="h-10 w-full rounded-lg border border-input bg-background px-3"/></label><label className="mb-4 block space-y-1.5 text-sm"><span className="text-muted-foreground">العملة</span><input maxLength={3} value={currency} onChange={e=>setCurrency(e.target.value.toUpperCase())} className="h-10 w-full rounded-lg border border-input bg-background px-3"/></label><AppButton className="w-full" onClick={()=>void saveRate()} disabled={saving || !tenantId}>{saving&&<Loader2 className="h-4 w-4 animate-spin"/>}حفظ التعريفة</AppButton></section>
        <section className="rounded-2xl border border-border bg-card p-5"><div className="mb-3 flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-primary"/><h2 className="font-semibold">تسوية الفترة</h2></div><p className="mb-4 text-sm text-muted-foreground">التسوية تحفظ عدد المشاهدات والسعر والفاتورة وتفاصيل الفيديوهات كلقطة ثابتة.</p>{overview?.settlement_blocked&&<div className="mb-4 flex gap-2 rounded-lg bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300"><AlertTriangle className="h-4 w-4 shrink-0"/>الفترة تتداخل مع تسوية سابقة. اختر تواريخ غير مسوّاة.</div>}<AppButton className="w-full" onClick={()=>void settle()} disabled={saving||busy||!overview||overview.settlement_blocked||Number(rate)<=0}><CheckCircle2 className="h-4 w-4"/>تأكيد التسوية</AppButton></section>
        <section className="rounded-2xl border border-border bg-card p-5"><h2 className="mb-3 font-semibold">آخر التسويات</h2><div className="space-y-3">{overview?.settlements.map(s=><div key={s.id} className="border-b border-border/70 pb-3 last:border-0"><button onClick={()=>void showSettlementItems(s.id)} className="w-full text-start"><div className="flex justify-between gap-2 text-sm font-medium"><span>{s.date_from} — {s.date_to}</span><span>{Number(s.amount).toFixed(2)} {s.currency}</span></div><p className="mt-1 text-xs text-muted-foreground">{Number(s.views).toLocaleString("ar-EG")} مشاهدة · {new Date(s.settled_at).toLocaleDateString("ar-EG")} · {expandedSettlement===s.id?"إخفاء التفاصيل":"عرض التفاصيل"}</p></button>{expandedSettlement===s.id&&<div className="mt-2 max-h-48 space-y-2 overflow-auto rounded-lg bg-muted/30 p-2">{settlementItems.map(item=><div key={item.bunny_video_id} className="flex justify-between gap-3 text-xs"><span className="truncate">{item.title}</span><span className="shrink-0 tabular-nums">{Number(item.views).toLocaleString("ar-EG")} · {Number(item.amount).toFixed(2)} {s.currency}</span></div>)}</div>}</div>)}{!overview?.settlements.length&&<p className="text-sm text-muted-foreground">لا توجد تسويات محفوظة حتى الآن.</p>}</div></section>
      </aside>
    </div>
  </AppPage></SuperAdminGuard>;
}

function Metric({ icon: Icon, label, value }: { icon: typeof Video; label: string; value: string | number }) {
  return <div className="rounded-xl border border-border bg-card p-4"><div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground"><Icon className="h-4 w-4 text-primary"/>{label}</div><div className="text-xl font-semibold tabular-nums">{typeof value === "number" ? value.toLocaleString("ar-EG") : value}</div></div>;
}
