"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale } from "next-intl";
import { Activity, AlertCircle, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, CircleDollarSign, Clock3, Database, Eye, HardDrive, Info, Loader2, RefreshCw, Search, Video, Waves } from "lucide-react";
import SuperAdminGuard from "@/components/auth/SuperAdminGuard";
import { AppButton, AppPage, AppPageHeader } from "@/components/ui";
import platformApi from "@/services/api/platform-axios";
import { toast } from "sonner";

type Tenant = { id: number; name: string; status: string; videos: number };
type VideoRow = {
  asset_id: number | null; video_id: string; title: string; uploaded_at: string | null;
  views: number; watch_time_seconds: number; storage_bytes: number; duration_seconds: number;
  status: string | number | null; lifetime_views: number; delivery_bytes: number;
  delivery_amount_usd: number | null; statistics_available: boolean; details_available: boolean; uploaded_at_source: "bunny" | "platform_record" | "unavailable";
};
type Overview = {
  tenant: { id: number; name: string };
  period: { from: string; to: string };
  generated_at: string;
  summary: { scope: "current_page"; views: number; amount: string | null; amount_data_quality: "exact" | "estimated" | null; amount_basis: string | null; delivery_bytes: number | null; amount_currency: string; videos_on_page: number; videos_total: number; statistics_available_videos: number; watch_time_seconds: number };
  billing: { pull_zone_id: number; month_to_date_amount: string | null; month_to_date_bandwidth_bytes: string | null; account_balance: string | null; last_recharge: { amount: number; timestamp: string | null; payer: string | null } | null; charges_breakdown: { traffic: string; storage: string; taxes: string; vat_rate_percent: number }; single_tenant_account: boolean; month_from: string; month_to: string; source: string; dedicated_library: boolean };
  library_totals: { videos: number; storage_bytes: number; bandwidth_bytes: number | null; encoded_bytes: number | null };
  delivery_billing: { available: boolean; reason: string | null; tier: string | null; price_per_gb: number | null; measured_from: string | null; measured_to: string | null; library_monthly_traffic_bytes: number | null; source: string };
  videos: VideoRow[]; page: number; pages: number; per_page: number;
};
type WalletLedger = {
  wallet: { balance: string; currency: string };
  data: Array<{ id: number; type: string; amount: string; currency: string; reason: string | null; reference: string | null; created_at: string | null }>;
};

function utcDate(date: Date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

const initialStart = new Date();
initialStart.setUTCDate(initialStart.getUTCDate() - 2);

function formatNumber(value: number, locale: string) {
  return new Intl.NumberFormat(locale).format(value || 0);
}

function formatBytes(value: number | null | undefined, locale: string) {
  if (value == null) return "—";
  if (value === 0) return `0 ${locale === "ar" ? "بايت" : "B"}`;
  const units = locale === "ar" ? ["بايت", "ك.بايت", "م.بايت", "ج.بايت", "ت.بايت"] : ["B", "KiB", "MiB", "GiB", "TiB"];
  let size = value;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit++; }
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(size)} ${units[unit]}`;
}

function formatDuration(value: number, locale: string) {
  const seconds = Math.max(0, Math.floor(value || 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  if (locale === "en") return hours ? `${hours}h ${minutes}m` : minutes ? `${minutes}m ${rest}s` : `${rest}s`;
  return hours ? `${hours} س ${minutes} د` : minutes ? `${minutes} د ${rest} ث` : `${rest} ث`;
}

function formatMoney(value: number | null, currency: string, locale: string) {
  if (value == null) return "—";
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US", { style: "currency", currency, maximumFractionDigits: 8 }).format(value);
}

function formatDate(value: string | null, locale: string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(new Date(value));
}

const copy = {
  ar: {
    title: "استهلاك فيديوهات Bunny", description: "بيانات المشاهدة والتخزين والتوصيل، مع توضيح مصدر كل قياس والفترة التي يغطيها.",
    tenant: "التنانت", chooseTenant: "اختر تنانت", from: "من تاريخ (UTC)", to: "إلى تاريخ (UTC)", refresh: "تحديث من Bunny", loading: "جارٍ تحميل البيانات…", search: "ابحث بعنوان الفيديو أو المعرّف", searchCount: "نتيجة في الصفحة الحالية",
    registeredVideos: "فيديو في مكتبة التنانت", pageViews: "مشاهدات فيديوهات الصفحة", pageWatchTime: "وقت المشاهدة في الصفحة", deliveryBytes: "التوصيل المقاس للفترة", estimatedCost: "إجمالي تكلفة الفترة المحددة", monthToDate: "فاتورة Bunny الفعلية هذا الشهر", periodExact: "قيمة Bunny الفعلية للفترة", periodEstimate: "تقدير تكلفة الفترة", monthlyBandwidth: "البيانات القابلة للفوترة منذ أول الشهر", monthlySource: "مصدر الرقم: Bunny Core /billing (ThisMonthCharges) — فاتورة الشهر الفعلية شاملة التوصيل والتخزين والضريبة.", noTenantMonthly: "الـ Pull Zone مشتركة، لذلك لا يمكن نسبة فاتورة Bunny الشهرية لهذا التنانت وحده بدقة.",
    trafficCharge: "رسوم التوصيل", storageCharge: "رسوم التخزين", taxCharge: "الضريبة", bunnyBalance: "رصيد حساب Bunny المتبقي", lastTopup: "آخر شحنة على Bunny", effectiveRate: "سعر Bunny الفعلي للجيجابايت", allocatedToTenant: "نسبة هذا التنانت من الحساب", allVideosBelong: "كل فيديوهات Bunny النشطة تتبع هذا التنانت (إسناد كامل دقيق).",
    registeredHelp: "عدد أصول الفيديو المرتبطة بالتنانت في المنصة.", pageHelp: "إجمالي Bunny للفيديوهات الظاهرة في الصفحة الحالية فقط.", deliveryHelp: "بايتات سجلات CDN المطابقة لمعرفات فيديوهات هذا التنانت.", sharedMonthlySource: "المصدر: Billing Summary من Bunny، إجمالي الـ Pull Zone المشترك تراكمي من أول الشهر لليوم (لا يُنسب لتنانت واحد بدقة).",
    walletTitle: "رصيد المحفظة وتتبع الشحنات", walletBalance: "الرصيد المتبقي", walletCredited: "إجمالي الشحنات/الإضافات", walletConsumed: "إجمالي الخصومات/الاستهلاك", walletCurrencyNote: "تنبيه: محفظة التنانت بعملة مختلفة عن فوترة Bunny (USD). لمقارنة استهلاك Bunny برصيد التنانت بدقة، سجّل الشحنات بعملة USD أو اعتمد سعر صرف ثابتًا وموثقًا.", walletUsdNote: "رصيد المحفظة بالدولار؛ قارنه بإجمالي استهلاك الفترة أعلاه لمعرفة المتبقي من الشحنة.", walletLink: "إدارة المحفظة وتسجيل شحنة", walletNone: "لا توجد حركات مسجلة لهذا التنانت.",
    sharedLibrary: "بيانات Bunny المرتبطة بالتنانت", sharedHelp: "تعرض بيانات مكتبة Bunny عند توفرها، وقد تكون المكتبة مشتركة بين أكثر من تنانت.", libraryVideos: "فيديو في المكتبة", libraryStorage: "تخزين المكتبة", libraryBandwidth: "نقل البيانات هذا الشهر", encoded: "حجم الترميزات",
    tableTitle: "تفاصيل الفيديوهات", tableHelp: "الإحصاءات والتخزين من Bunny Stream. بايتات الفترة الأقدم من ٣ أيام تقديرية حسب حصة المشاهدات عند مشاركة المكتبة.", video: "الفيديو", uploaded: "تاريخ الرفع", periodViews: "مشاهدات الفترة", watchTime: "وقت المشاهدة", lifetimeViews: "مشاهدات إجمالية", storage: "التخزين الحالي", duration: "مدة الفيديو", status: "حالة Bunny", delivered: "بايتات التوصيل", estimate: "التكلفة التقديرية", details: "تفاصيل القياس", bunnyId: "معرّف Bunny", statsSource: "مصدر المشاهدات", detailSource: "مصدر التخزين والحالة", deliverySource: "مصدر التوصيل", statsAvailable: "فيديو له إحصاءات متاحة", missingVideo: "الفيديو غير موجود حاليًا في مكتبة Bunny؛ لن نعرض قيمًا صفرية على أنها استخدام حقيقي.", statsUnavailable: "تعذر جلب إحصاءات هذا الفيديو من Bunny.", platformDate: "تاريخ سجل المنصة", bunnyDate: "تاريخ Bunny",
    deliveryAvailable: "قياس التوصيل متاح", deliveryUnavailable: "لا يمكن قياس التوصيل لهذه الفترة", measured: "الفترة المقاسة فعليًا", tier: "نوع التسعير", price: "سعر الحساب المستخدم", source: "المصدر", fetched: "وقت جلب الاستجابة", noTenants: "لا توجد تنانتات مرتبطة بفيديوهات Bunny.", noVideos: "لا توجد فيديوهات في هذه الصفحة.", noMatch: "لا توجد نتائج مطابقة للبحث.", page: "صفحة", of: "من", next: "التالي", previous: "السابق", empty: "غير متاح", notAttributed: "تكلفة Bunny المعروضة هنا تقدير لتوصيل الفيديو فقط وليست إجمالي فاتورة الحساب. التخزين والترميز والخدمات المشتركة لا يمكن نسبتها بدقة لكل تنانت من المكتبة المشتركة.", deliveryWindow: "آخر ٣ أيام تُقاس من سجلات الطلبات الفعلية. للفترات الأقدم، إجمالي بايتات الـ Pull Zone يأتي من إحصاءات Bunny التاريخية؛ وعند مشاركة المكتبة يوزع النظام الإجمالي تقديريًا حسب حصة فيديوهات التنانت من المشاهدات.", selectDates: "اختر التنانت والفترة لعرض بياناته.", failed: "تعذر تحميل بيانات Bunny", noCost: "لا يظهر تقدير تكلفة لأن القياس أو التعرفة غير متاحين.", approximate: "تقديري", actual: "مقاس من Bunny", notLoaded: "لم يتم تحميل تفاصيل Bunny لهذا الفيديو.",
  },
  en: {
    title: "Bunny video usage", description: "Playback, storage, and delivery data with the source and coverage period shown for each metric.",
    tenant: "Tenant", chooseTenant: "Select a tenant", from: "From (UTC)", to: "To (UTC)", refresh: "Refresh from Bunny", loading: "Loading data…", search: "Search by video title or ID", searchCount: "matches on this page",
    registeredVideos: "Videos in tenant library", pageViews: "Views for videos on this page", pageWatchTime: "Watch time on this page", deliveryBytes: "Measured delivery", estimatedCost: "Total for selected period", monthToDate: "Actual Bunny invoice this month", periodExact: "Actual Bunny amount for this period", periodEstimate: "Estimated cost for this period", monthlyBandwidth: "Billable bandwidth since month start", monthlySource: "Source: Bunny Core /billing (ThisMonthCharges) — actual month-to-date invoice including traffic, storage and VAT.",
    trafficCharge: "Traffic charge", storageCharge: "Storage charge", taxCharge: "VAT / Tax", bunnyBalance: "Remaining Bunny account balance", lastTopup: "Last Bunny top-up", effectiveRate: "Actual Bunny rate per GB", allocatedToTenant: "Tenant share of account", allVideosBelong: "All active Bunny Stream videos belong to this tenant (exact full attribution).",
    registeredHelp: "Video assets linked to this tenant in the platform.", pageHelp: "Bunny totals for videos shown on the current page only.", deliveryHelp: "CDN log bytes matched to this tenant’s video IDs.", sharedMonthlySource: "Source: Bunny Billing Summary MonthlyUsage for the shared Pull Zone, cumulative from the first of this month through today (not directly attributable to one tenant).",
    walletTitle: "Wallet balance & top-up tracking", walletBalance: "Remaining balance", walletCredited: "Total credited", walletConsumed: "Total debited", walletCurrencyNote: "Note: this tenant’s wallet uses a different currency from Bunny billing (USD). To compare Bunny consumption with the tenant balance accurately, record top-ups in USD or apply a documented fixed exchange rate.", walletUsdNote: "Wallet is in USD; compare it with the selected-period total above to see how much of the top-up remains.", walletLink: "Manage wallet & record top-up", walletNone: "No transactions recorded for this tenant.",
    sharedLibrary: "Bunny data linked to tenant", sharedHelp: "Shows Bunny library data when available. The library may be shared across tenants.", libraryVideos: "Library videos", libraryStorage: "Library storage", libraryBandwidth: "Bandwidth this month", encoded: "Encoded size",
    tableTitle: "Video details", tableHelp: "Playback and storage come from Bunny Stream. Per video bytes before the 3 day log window are estimated from view share when a library is shared.", video: "Video", uploaded: "Uploaded", periodViews: "Period views", watchTime: "Watch time", lifetimeViews: "Lifetime views", storage: "Current storage", duration: "Duration", status: "Bunny status", delivered: "Delivery bytes", estimate: "Estimated cost", details: "Measurement details", bunnyId: "Bunny ID", statsSource: "Views source", detailSource: "Storage and status source", deliverySource: "Delivery source", statsAvailable: "videos with available statistics", missingVideo: "This video is no longer in the Bunny library. Zero values are hidden so they are not mistaken for actual usage.", statsUnavailable: "Bunny could not return statistics for this video.", platformDate: "Platform record date", bunnyDate: "Bunny upload date",
    deliveryAvailable: "Delivery measurement available", deliveryUnavailable: "Delivery cannot be measured for this period", measured: "Actual measured period", tier: "Pricing tier", price: "Rate used", source: "Source", fetched: "Response retrieved", noTenants: "No tenants with Bunny videos were found.", noVideos: "No videos on this page.", noMatch: "No matching videos.", page: "Page", of: "of", next: "Next", previous: "Previous", empty: "Unavailable", notAttributed: "The Bunny amount shown here is an estimate for video delivery only, not the full account invoice. Shared storage, encoding, and other services cannot be accurately attributed to each tenant from a shared library.", deliveryWindow: "The latest 3 days use actual request logs. For earlier dates, total Pull Zone bytes come from Bunny historical statistics; when a library is shared, the tenant amount is estimated by its videos’ share of library views.", selectDates: "Select a tenant and period to view usage.", failed: "Could not load Bunny data", noCost: "No cost estimate is shown because the measurement or rate is unavailable.", noTenantMonthly: "The Pull Zone is shared, so Bunny’s monthly charge cannot be assigned exactly to this tenant.", approximate: "Estimate", actual: "Measured by Bunny", notLoaded: "Bunny details were not loaded for this video.",
  },
} as const;

export default function BunnyBillingPage() {
  const locale = useLocale() === "en" ? "en" : "ar";
  const t = copy[locale];
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [tenantId, setTenantId] = useState("");
  const [from, setFrom] = useState(utcDate(initialStart));
  const [to, setTo] = useState(utcDate(new Date()));
  const [page, setPage] = useState(1);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [walletLedger, setWalletLedger] = useState<WalletLedger | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadingTenants, setLoadingTenants] = useState(true);
  const [search, setSearch] = useState("");
  const [loadError, setLoadError] = useState("");

  const loadTenants = useCallback(async () => {
    setLoadingTenants(true);
    try {
      const { data } = await platformApi.get<Tenant[]>("/bunny-center/billing/tenants");
      setTenants(data);
      setTenantId((current) => current && data.some((tenant) => String(tenant.id) === current) ? current : String(data[0]?.id ?? ""));
    } catch (error: any) {
      toast.error(error?.response?.data?.message || t.failed);
    } finally {
      setLoadingTenants(false);
    }
  }, [t.failed]);

  const loadOverview = useCallback(async () => {
    if (!tenantId || !from || !to || from > to) return;
    setBusy(true);
    setLoadError("");
    setOverview(null);
    try {
      const { data } = await platformApi.get<Overview>(`/bunny-center/billing/tenants/${tenantId}`, { params: { from, to, page, per_page: 25 } });
      setOverview(data);
    } catch (error: any) {
      const message = error?.response?.data?.message || t.failed;
      setLoadError(message);
      setOverview(null);
    } finally {
      setBusy(false);
    }
  }, [tenantId, from, to, page, t.failed]);

  const loadWalletLedger = useCallback(async () => {
    if (!tenantId) { setWalletLedger(null); return; }
    try {
      const { data } = await platformApi.get<WalletLedger>(`/billing-wallets/${tenantId}/transactions`, { params: { per_page: 100 } });
      setWalletLedger(data);
    } catch {
      setWalletLedger(null);
    }
  }, [tenantId]);

  useEffect(() => { void loadTenants(); }, [loadTenants]);
  useEffect(() => { void loadOverview(); }, [loadOverview]);
  useEffect(() => { void loadWalletLedger(); }, [loadWalletLedger]);

  const videos = useMemo(() => {
    const term = search.trim().toLocaleLowerCase(locale === "ar" ? "ar" : "en");
    if (!term) return overview?.videos ?? [];
    return (overview?.videos ?? []).filter((video) => `${video.title} ${video.video_id}`.toLocaleLowerCase(locale === "ar" ? "ar" : "en").includes(term));
  }, [locale, overview?.videos, search]);

  async function refresh() {
    await loadTenants();
    await loadOverview();
  }

  const dateInvalid = Boolean(from && to && from > to);
  const delivery = overview?.delivery_billing;
  const walletStats = useMemo(() => {
    const rows = walletLedger?.data ?? [];
    const credited = rows.filter((row) => Number(row.amount) > 0).reduce((sum, row) => sum + Number(row.amount), 0);
    const debited = rows.filter((row) => Number(row.amount) < 0).reduce((sum, row) => sum + Math.abs(Number(row.amount)), 0);
    return { credited, debited, balance: Number(walletLedger?.wallet.balance ?? 0), currency: walletLedger?.wallet.currency ?? "USD", count: rows.length };
  }, [walletLedger]);

  return <SuperAdminGuard><AppPage maxWidth="full">
    <div dir={locale === "ar" ? "rtl" : "ltr"} className="space-y-5">
      <AppPageHeader title={t.title} description={t.description} actions={<AppButton variant="outline" size="sm" onClick={() => void refresh()} disabled={busy || loadingTenants}><RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`}/>{t.refresh}</AppButton>} />

      <section className="grid gap-3 rounded-2xl border border-border bg-card p-4 md:grid-cols-[minmax(220px,1.4fr)_1fr_1fr_auto] md:items-end">
    <label className="space-y-1.5 text-sm"><span className="flex items-center gap-2 font-medium"><Database className="h-4 w-4 text-primary"/>{t.tenant}</span><select value={tenantId} onChange={(event) => { setTenantId(event.target.value); setPage(1); setOverview(null); }} className="h-11 w-full rounded-lg border border-input bg-background px-3" disabled={loadingTenants}><option value="">{loadingTenants ? t.loading : t.chooseTenant}</option>{tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}</select></label>
        <label className="space-y-1.5 text-sm"><span className="font-medium">{t.from}</span><input type="date" value={from} max={to} onChange={(event) => { setFrom(event.target.value); setPage(1); }} className="h-11 w-full rounded-lg border border-input bg-background px-3"/></label>
        <label className="space-y-1.5 text-sm"><span className="font-medium">{t.to}</span><input type="date" value={to} min={from} max={utcDate(new Date())} onChange={(event) => { setTo(event.target.value); setPage(1); }} className="h-11 w-full rounded-lg border border-input bg-background px-3"/></label>
        <AppButton variant="outline" className="h-11" onClick={() => void loadOverview()} disabled={busy || !tenantId || dateInvalid}><CalendarDays className="h-4 w-4"/>{locale === "ar" ? "تطبيق الفترة" : "Apply period"}</AppButton>
        {dateInvalid && <p className="text-sm text-destructive md:col-span-4">{locale === "ar" ? "تاريخ البداية يجب أن يسبق تاريخ النهاية." : "The start date must be before the end date."}</p>}
      </section>

      {busy && !overview && <div className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card py-12 text-sm text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin"/>{t.loading}</div>}
      {loadError && <div role="alert" className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"><AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive"/><div><p className="font-semibold">{t.failed}</p><p className="mt-1 text-muted-foreground">{loadError}</p></div></div>}

      {!tenantId && !loadingTenants && <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">{tenants.length ? t.selectDates : t.noTenants}</div>}

      {overview && <>
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <Metric icon={Video} label={t.registeredVideos} value={formatNumber(overview.summary.videos_total, locale)} help={t.registeredHelp}/>
          <Metric icon={Eye} label={t.pageViews} value={formatNumber(overview.summary.views, locale)} help={`${t.pageHelp} (${formatNumber(overview.summary.statistics_available_videos, locale)} / ${formatNumber(overview.summary.videos_on_page, locale)} ${t.statsAvailable})`}/>
          <Metric icon={Clock3} label={t.pageWatchTime} value={formatDuration(overview.summary.watch_time_seconds, locale)} help={`${t.pageHelp} (${formatNumber(overview.summary.statistics_available_videos, locale)} / ${formatNumber(overview.summary.videos_on_page, locale)} ${t.statsAvailable})`}/>
          <Metric icon={Waves} label={t.deliveryBytes} value={formatBytes(overview.summary.delivery_bytes, locale)} help={t.deliveryHelp}/>
          <Metric icon={CircleDollarSign} label={t.estimatedCost} value={overview.summary.amount === null ? t.empty : formatMoney(Number(overview.summary.amount), overview.summary.amount_currency, locale)} help={overview.summary.amount_data_quality === "exact" ? t.periodExact : overview.summary.amount_data_quality === "estimated" ? `${t.periodEstimate} · ${overview.summary.amount_basis}` : (delivery?.reason || t.noCost)}/>
        </section>

        <section className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4"><div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="flex items-center gap-2 font-semibold"><CircleDollarSign className="h-5 w-5 text-emerald-700"/>{t.monthToDate}</h2><p className="mt-1 text-xs text-muted-foreground">{overview.billing.single_tenant_account ? t.monthlySource : t.sharedMonthlySource}</p></div><div className="text-end"><p className="text-2xl font-bold tabular-nums">{overview.billing.month_to_date_amount === null ? t.empty : formatMoney(Number(overview.billing.month_to_date_amount), "USD", locale)}</p><p className="mt-1 text-xs text-muted-foreground">{overview.billing.month_from} — {overview.billing.month_to} · Pull Zone #{overview.billing.pull_zone_id}</p></div></div><div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="rounded-lg bg-background/70 p-2"><p className="text-muted-foreground">{t.trafficCharge}</p><p className="font-semibold tabular-nums">{formatMoney(Number(overview.billing.charges_breakdown.traffic), "USD", locale)}</p></div>
          <div className="rounded-lg bg-background/70 p-2"><p className="text-muted-foreground">{t.storageCharge}</p><p className="font-semibold tabular-nums">{formatMoney(Number(overview.billing.charges_breakdown.storage), "USD", locale)}</p></div>
          <div className="rounded-lg bg-background/70 p-2"><p className="text-muted-foreground">{t.taxCharge}</p><p className="font-semibold tabular-nums">{formatMoney(Number(overview.billing.charges_breakdown.taxes), "USD", locale)}</p></div>
          <div className="rounded-lg bg-background/70 p-2"><p className="text-muted-foreground">{t.bunnyBalance}</p><p className="font-semibold tabular-nums">{formatMoney(overview.billing.account_balance === null ? null : Number(overview.billing.account_balance), "USD", locale)}</p></div>
        </div><div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-emerald-700/10 pt-3 text-xs text-muted-foreground"><span>{t.monthlyBandwidth}: {formatBytes(overview.billing.month_to_date_bandwidth_bytes === null ? null : Number(overview.billing.month_to_date_bandwidth_bytes), locale)} · {t.effectiveRate}: {delivery?.price_per_gb != null ? formatMoney(delivery.price_per_gb, "USD", locale) : "—"}</span><span>{overview.billing.last_recharge ? `${t.lastTopup}: ${formatMoney(overview.billing.last_recharge.amount, "USD", locale)}` : ""} · {overview.billing.source}</span></div></section>

        <section className="rounded-2xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-semibold"><CircleDollarSign className="h-5 w-5 text-primary"/>{t.walletTitle}</h2><a href="/superadmin/dashboard/billing-wallets" className="text-xs font-medium text-primary hover:underline">{t.walletLink}</a></div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-muted/30 p-3"><p className="text-[11px] text-muted-foreground">{t.walletBalance}</p><p className="mt-1 text-lg font-semibold tabular-nums">{formatMoney(walletStats.balance, walletStats.currency, locale)}</p></div>
            <div className="rounded-xl border border-border bg-muted/30 p-3"><p className="text-[11px] text-muted-foreground">{t.walletCredited}</p><p className="mt-1 text-lg font-semibold tabular-nums text-emerald-600">{formatMoney(walletStats.credited, walletStats.currency, locale)}</p></div>
            <div className="rounded-xl border border-border bg-muted/30 p-3"><p className="text-[11px] text-muted-foreground">{t.walletConsumed}</p><p className="mt-1 text-lg font-semibold tabular-nums text-destructive">{formatMoney(walletStats.debited, walletStats.currency, locale)}</p></div>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">{walletStats.currency === "USD" ? t.walletUsdNote : t.walletCurrencyNote}</p>
        </section>

        <section className={`rounded-2xl border p-4 ${delivery?.available ? "border-emerald-500/30 bg-emerald-500/5" : "border-amber-500/30 bg-amber-500/5"}`}>
          <div className="flex items-start gap-3"><div className="mt-0.5 rounded-full bg-background/70 p-2">{delivery?.available ? <CheckCircle2 className="h-5 w-5 text-emerald-600"/> : <AlertCircle className="h-5 w-5 text-amber-600"/>}</div><div className="min-w-0 flex-1"><h2 className="font-semibold">{delivery?.available ? t.deliveryAvailable : t.deliveryUnavailable}</h2><p className="mt-1 text-sm text-muted-foreground">{delivery?.available ? t.deliveryWindow : (delivery?.reason || t.deliveryWindow)}</p>
            {delivery?.available && <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2 xl:grid-cols-4"><InfoItem label={t.measured} value={`${formatDate(delivery.measured_from, locale)} — ${formatDate(delivery.measured_to, locale)}`}/><InfoItem label={t.tier} value={delivery.tier || t.empty}/><InfoItem label={t.price} value={delivery.price_per_gb == null ? t.empty : `${delivery.price_per_gb} USD / GB`}/><InfoItem label={t.source} value={delivery.source}/></div>}
          </div></div>
          <p className="mt-3 border-t border-current/10 pt-3 text-xs leading-6 text-muted-foreground">{t.notAttributed}</p>
        </section>

        <section className="rounded-2xl border border-border bg-card p-4">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold">{t.sharedLibrary}</h2><p className="mt-1 text-xs text-muted-foreground">{t.sharedHelp}</p></div><span className="rounded-full bg-muted px-3 py-1 text-xs">{overview.tenant.name}</span></div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4"><InfoMetric icon={Video} label={t.libraryVideos} value={formatNumber(overview.library_totals.videos, locale)}/><InfoMetric icon={HardDrive} label={t.libraryStorage} value={formatBytes(overview.library_totals.storage_bytes, locale)}/><InfoMetric icon={Waves} label={t.libraryBandwidth} value={formatBytes(overview.library_totals.bandwidth_bytes, locale)}/><InfoMetric icon={Activity} label={t.encoded} value={formatBytes(overview.library_totals.encoded_bytes, locale)}/></div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-border bg-card">
          <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center lg:justify-between"><div><h2 className="font-semibold">{t.tableTitle}</h2><p className="mt-1 text-xs text-muted-foreground">{t.tableHelp}</p></div><label className="relative block w-full lg:max-w-sm"><Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t.search} className="h-10 w-full rounded-lg border border-input bg-background ps-9 pe-3 text-sm"/></label></div>
          {busy && <div className="flex items-center gap-2 border-b border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin"/>{t.loading}</div>}
          <div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[1450px] text-sm"><thead className="bg-muted/40 text-xs text-muted-foreground"><tr><th className="p-3 text-start">{t.video}</th><th className="p-3 text-start">{t.uploaded}</th><th className="p-3 text-end">{t.periodViews}</th><th className="p-3 text-end">{t.watchTime}</th><th className="p-3 text-end">{t.lifetimeViews}</th><th className="p-3 text-end">{t.storage}</th><th className="p-3 text-end">{t.duration}</th><th className="p-3 text-center">{t.status}</th><th className="p-3 text-end">{t.delivered}</th><th className="p-3 text-end">{t.estimate}</th><th className="p-3 text-center">{t.details}</th></tr></thead>
              <tbody>{videos.map((video) => <tr key={video.video_id} className="border-t border-border/70 align-top hover:bg-muted/20"><td className="max-w-[260px] p-3"><p className="truncate font-medium" title={video.title}>{video.title}</p><p className="mt-1 truncate font-mono text-[10px] text-muted-foreground" title={video.video_id}>{video.video_id}</p>{!video.details_available && <span className="mt-2 inline-flex rounded-full bg-amber-500/10 px-2 py-1 text-[10px] text-amber-700">{t.missingVideo}</span>}</td><td className="p-3 text-muted-foreground" title={video.uploaded_at_source === "bunny" ? t.bunnyDate : t.platformDate}><span>{formatDate(video.uploaded_at, locale)}</span><span className="mt-1 block text-[10px]">{video.uploaded_at_source === "bunny" ? t.bunnyDate : t.platformDate}</span></td><td className="p-3 text-end tabular-nums">{video.statistics_available ? formatNumber(video.views, locale) : t.empty}</td><td className="p-3 text-end tabular-nums">{video.statistics_available ? formatDuration(video.watch_time_seconds, locale) : t.empty}</td><td className="p-3 text-end tabular-nums">{video.details_available ? formatNumber(video.lifetime_views, locale) : t.empty}</td><td className="p-3 text-end tabular-nums">{video.details_available ? formatBytes(video.storage_bytes, locale) : t.empty}</td><td className="p-3 text-end tabular-nums">{video.details_available ? formatDuration(video.duration_seconds, locale) : t.empty}</td><td className="p-3 text-center"><span className="rounded-full border border-border px-2 py-1 text-xs">{video.details_available ? (video.status ?? t.empty) : t.empty}</span></td><td className="p-3 text-end tabular-nums">{delivery?.available ? formatBytes(video.delivery_bytes, locale) : t.empty}</td><td className="p-3 text-end tabular-nums">{formatMoney(video.delivery_amount_usd, "USD", locale)}</td><td className="p-3 text-center"><details className="relative"><summary className="cursor-pointer text-primary">{t.details}</summary><div className="absolute end-0 z-10 mt-2 w-72 rounded-xl border border-border bg-popover p-3 text-start shadow-lg"><p className="break-all font-mono text-[11px]">{t.bunnyId}: {video.video_id}</p><p className="mt-2 text-xs">{t.statsSource}: {video.statistics_available ? t.actual : t.statsUnavailable}</p><p className="mt-1 text-xs">{t.detailSource}: {video.details_available ? "Bunny Stream API" : t.notLoaded}</p><p className="mt-1 text-xs">{t.deliverySource}: {delivery?.available ? delivery.source : (delivery?.reason || t.empty)}</p></div></details></td></tr>)}</tbody>
            </table></div>
          <div className="space-y-3 p-3 md:hidden">{videos.map((video) => <article key={video.video_id} className="rounded-xl border border-border p-3"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="truncate text-sm font-semibold">{video.title}</h3><p className="mt-1 truncate font-mono text-[10px] text-muted-foreground">{video.video_id}</p></div><span className="shrink-0 rounded-full border border-border px-2 py-1 text-[10px]">{video.details_available ? (video.status ?? t.empty) : t.empty}</span></div>{!video.details_available && <p className="mt-2 rounded-lg bg-amber-500/10 p-2 text-xs leading-5 text-amber-800">{t.missingVideo}</p>}<p className="mt-2 text-[11px] text-muted-foreground">{t.uploaded}: {formatDate(video.uploaded_at, locale)}</p><div className="mt-3 grid grid-cols-2 gap-2"><InfoItem label={t.periodViews} value={video.statistics_available ? formatNumber(video.views, locale) : t.empty}/><InfoItem label={t.watchTime} value={video.statistics_available ? formatDuration(video.watch_time_seconds, locale) : t.empty}/><InfoItem label={t.lifetimeViews} value={video.details_available ? formatNumber(video.lifetime_views, locale) : t.empty}/><InfoItem label={t.storage} value={video.details_available ? formatBytes(video.storage_bytes, locale) : t.empty}/><InfoItem label={t.duration} value={video.details_available ? formatDuration(video.duration_seconds, locale) : t.empty}/><InfoItem label={t.delivered} value={delivery?.available ? formatBytes(video.delivery_bytes, locale) : t.empty}/><InfoItem label={t.estimate} value={formatMoney(video.delivery_amount_usd, "USD", locale)}/></div><details className="mt-3 border-t border-border pt-2"><summary className="cursor-pointer text-xs font-medium text-primary">{t.details}</summary><div className="space-y-1 pt-2 text-xs text-muted-foreground"><p>{t.statsSource}: {video.statistics_available ? t.actual : t.statsUnavailable}</p><p>{t.detailSource}: {video.details_available ? "Bunny Stream API" : t.notLoaded}</p><p>{t.deliverySource}: {delivery?.available ? delivery.source : (delivery?.reason || t.empty)}</p></div></details></article>)}</div>
          {!videos.length && <div className="p-10 text-center text-sm text-muted-foreground">{overview.videos.length ? t.noMatch : t.noVideos}</div>}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border p-3"><span className="text-xs text-muted-foreground">{formatNumber(videos.length, locale)} {t.searchCount} · {t.page} {formatNumber(overview.page, locale)} {t.of} {formatNumber(overview.pages, locale)} · {formatNumber(overview.summary.videos_total, locale)} {t.registeredVideos}</span><div className="flex gap-2"><AppButton variant="outline" size="sm" disabled={page <= 1 || busy} onClick={() => setPage((value) => value - 1)}><ChevronLeft className="h-4 w-4"/>{t.previous}</AppButton><AppButton variant="outline" size="sm" disabled={page >= overview.pages || busy} onClick={() => setPage((value) => value + 1)}>{t.next}<ChevronRight className="h-4 w-4"/></AppButton></div></div>
        </section>

        <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/20 p-4 text-xs leading-6 text-muted-foreground"><Info className="mt-0.5 h-4 w-4 shrink-0 text-primary"/><p>{t.pageHelp} {t.deliveryWindow} {t.notAttributed}</p></div>
        <p className="text-end text-[11px] text-muted-foreground">{t.fetched}: {formatDate(overview.generated_at, locale)} UTC</p>
      </>}
    </div>
  </AppPage></SuperAdminGuard>;
}

function Metric({ icon: Icon, label, value, help }: { icon: typeof Video; label: string; value: string; help: string }) {
  return <article className="rounded-xl border border-border bg-card p-4"><div className="flex items-start justify-between gap-2"><p className="text-xs font-medium leading-5 text-muted-foreground">{label}</p><Icon className="h-4 w-4 shrink-0 text-primary"/></div><p className="mt-3 text-xl font-semibold tabular-nums">{value}</p><p className="mt-2 text-[11px] leading-5 text-muted-foreground">{help}</p></article>;
}

function InfoMetric({ icon: Icon, label, value }: { icon: typeof Video; label: string; value: string }) {
  return <div className="flex items-center gap-3 rounded-xl bg-muted/30 p-3"><Icon className="h-4 w-4 shrink-0 text-muted-foreground"/><div className="min-w-0"><p className="text-[11px] text-muted-foreground">{label}</p><p className="truncate text-sm font-semibold tabular-nums">{value}</p></div></div>;
}

function InfoItem({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg bg-background/70 p-3"><p className="text-[11px] text-muted-foreground">{label}</p><p className="mt-1 break-words text-xs font-medium">{value}</p></div>;
}
