"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AlertTriangle, Clock3, RefreshCw, ShieldCheck } from "lucide-react";
import SuperAdminGuard from "@/components/auth/SuperAdminGuard";
import { AppButton, AppPage, AppPageHeader } from "@/components/ui";
import platformApi from "@/services/api/platform-axios";
import { toast } from "sonner";
import BunnyBillingPage from "../bunny-billing/page";
import BunnyCenterPage from "../bunny-center/page";
import BunnySettingsPage from "../bunny-settings/page";
import BillingWalletsPage from "../billing-wallets/page";

type Preview = { id: number; tenant_id: number; source_snapshot_id: number | null; pricing_version_id: number | null; billing_period: string; metric: string; units: string; amount: string | null; markup_percent?: string; data_quality: "exact" | "estimated"; units_data_quality: "exact" | "estimated"; amount_data_quality: "exact" | "estimated" | null; currency: string | null; status: string; hold_reason: string | null; held_since: string | null; calculation_inputs: Record<string, unknown> | null };
type TenantRow = { id: number; name: string; charging_mode: "shadow" | "live"; sync_status: string | null; last_synced_at: string | null; wallet_balance: string; wallet_currency: string; charges: Array<{currency:string;total:string}>; previews: Preview[]; active_violations: Array<{ feature: string }> };
type Dashboard = { account_billing: Record<string, any> | null; wallet_liabilities: Array<{ currency: string; balance_total: string }>; charging_mode: "shadow" | "live"; storage_pricing_mode: "held" | "library_storage_usage" | "bundled_in_bandwidth"; max_hold_hours:number; invoice_checks:Array<Record<string,any>>; tenants: TenantRow[]; reconciliation_runs: Array<Record<string, any>>; held_previews: Preview[]; pricing_versions: Array<Record<string, any>>; region_mappings: Array<Record<string, any>>; alerts: Array<Record<string, any>> };
type BillingAuditRow = { id:number; actor_id:number|null; actor_name:string|null; tenant_id:number|null; tenant_name:string|null; action:string; subject_type:string; subject_id:string|null; data:Record<string,unknown>|string|null; created_at:string };
type BunnyAccount = { currency: string; period: { from: string; to: string }; account: { month_charges: number; all_pull_zones_bandwidth_bytes: number; account_traffic_cost: number; storage_cost: number }; stream_pull_zone: { id: number; name: string | null; bandwidth_bytes: number; bandwidth_gb: number; cost: number } | null; source: string; note: string };
const translationKeys = ["title", "description", "refresh", "mode", "shadow", "live", "switchLive", "switchShadow", "confirmation", "confirm", "tenants", "tenant", "status", "synced", "expected", "bunnySourceAmount", "quality", "unitsQuality", "underReview", "exact", "estimated", "hold", "accountBalance", "accountCharges", "accountBandwidth", "accountStorage", "walletLiabilities", "reconciliation", "storageUnavailable", "pricing", "pricingScope", "allTenants", "metric", "unitPrice", "markup", "currency", "unit", "save", "monthlyUsage", "billingAmount", "enterConfirm", "modeSaved", "tenantMode", "saveTenantMode", "evidence", "rawSnapshot", "inherit", "priceSaved", "error", "saveError", "notConfigured", "empty", "alert", "violations", "reconciliationStatus", "variance", "systemStorage", "period", "reference", "geo", "region", "saveRegion", "invoice", "pullZone", "amount", "check", "reconciliationOk", "held", "shadowState", "charged", "ready", "maxHold"] as const;

export default function BunnyUsagePage() {
  const locale = useLocale() === "en" ? "en" : "ar";
  const ta = useTranslations("billingAdmin");
  const t = Object.fromEntries(translationKeys.map((key) => [key, ta(key)])) as Record<(typeof translationKeys)[number], string>;
  const [data, setData] = useState<Dashboard | null>(null);
  const [liveAccount, setLiveAccount] = useState<BunnyAccount | null>(null);
  const [activeTab, setActiveTab] = useState<string | undefined>("usage");
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [tenantModes, setTenantModes] = useState<Record<number, string>>({});
  const [evidence, setEvidence] = useState<Record<number, unknown>>({});
  const [metric, setMetric] = useState("bunny_monthly_usage_amount");
  const [pricingTenant, setPricingTenant] = useState("");
  const [unitPrice, setUnitPrice] = useState("1");
  const [markup, setMarkup] = useState("0");
  const [currency, setCurrency] = useState("USD");
  const [unit, setUnit] = useState("USD");
  const [geoKey, setGeoKey] = useState("");
  const [region, setRegion] = useState("");
  const [mappingSource, setMappingSource] = useState("");
  const [invoicePeriod, setInvoicePeriod] = useState(new Date().toISOString().slice(0, 7));
  const [pullZone, setPullZone] = useState("");
  const [invoiceAmount, setInvoiceAmount] = useState("");
  const [storageMode, setStorageMode] = useState<Dashboard["storage_pricing_mode"]>("held");
  const [auditRows, setAuditRows] = useState<BillingAuditRow[]>([]);
  const [auditFilter, setAuditFilter] = useState({actor_id:"",tenant_id:"",action:"",from:"",to:""});
  const [auditLoaded, setAuditLoaded] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const [dashboard, account] = await Promise.allSettled([
        platformApi.get<Dashboard>("/bunny-usage"),
        platformApi.get<BunnyAccount>("/bunny-center/billing/account"),
      ]);
      if (dashboard.status === "rejected") throw dashboard.reason;
      setData(dashboard.value.data);
      setStorageMode(dashboard.value.data.storage_pricing_mode);
      if (account.status === "fulfilled") setLiveAccount(account.value.data);
      else setLiveAccount(null);
    }
    catch (error: any) { toast.error(error?.response?.data?.message || t.error); }
    finally { setBusy(false); }
  }, [t.error]);
  useEffect(() => { void load(); }, [load]);

  async function setMode(mode: "shadow" | "live" | "inherit", tenantId?: number) {
    const confirmationText = mode === "live" ? confirmation : mode === "inherit" ? "Remove tenant override" : "Return to shadow mode";
    if (mode === "live" && confirmationText !== "ENABLE LIVE BUNNY BILLING") { toast.error(t.enterConfirm); return; }
    try { await platformApi.put("/bunny-usage/charging-mode", { mode, tenant_id: tenantId, confirmation: confirmationText }); setConfirmation(""); setTenantModes({}); toast.success(t.modeSaved); await load(); }
    catch (error: any) { toast.error(error?.response?.data?.message || t.saveError); }
  }

  async function loadEvidence(preview: Preview) {
    if (!preview.source_snapshot_id) return;
    try { const response = await platformApi.get(`/bunny-usage/snapshots/${preview.source_snapshot_id}`); setEvidence((current) => ({ ...current, [preview.id]: { calculation_inputs: preview.calculation_inputs, pricing_version_id: preview.pricing_version_id, source: response.data } })); }
    catch (error: any) { toast.error(error?.response?.data?.message || t.saveError); }
  }

  async function savePrice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try { const now = new Date(); const effectiveFrom = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString(); await platformApi.post("/bunny-usage/pricing", { metric, tenant_id: pricingTenant ? Number(pricingTenant) : null, unit_price: unitPrice, markup_percent: markup, currency, unit, effective_from: effectiveFrom }); toast.success(t.priceSaved); await load(); }
    catch (error: any) { toast.error(error?.response?.data?.message || t.saveError); }
  }

  async function saveMapping(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try { await platformApi.put("/bunny-usage/region-mappings", { geo_key: geoKey, billing_region: region, mapping_status: mappingSource ? "confirmed" : "unconfirmed", confirmation_source: mappingSource || undefined }); setGeoKey(""); setRegion(""); setMappingSource(""); toast.success(t.priceSaved); await load(); }
    catch (error: any) { toast.error(error?.response?.data?.message || t.saveError); }
  }

  async function checkInvoice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try { const response = await platformApi.post("/bunny-usage/invoice-checks", { billing_period: invoicePeriod, pull_zone_id: pullZone, invoice_amount: invoiceAmount, currency }); toast.info(`${response.data.reported_monthly_usage} → ${response.data.variance} ${currency}`); }
    catch (error: any) { toast.error(error?.response?.data?.message || t.saveError); }
  }

  async function saveStorageMode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try { await platformApi.put("/bunny-usage/storage-pricing-mode", { mode: storageMode, tenant_id: pricingTenant ? Number(pricingTenant) : undefined }); toast.success(t.priceSaved); await load(); }
    catch (error: any) { toast.error(error?.response?.data?.message || ta("error")); }
  }

  async function recheck(preview: Preview) {
    try { await platformApi.post(`/bunny-usage/previews/${preview.id}/recheck`); toast.info(ta("releaseQueued")); }
    catch (error: any) { toast.error(error?.response?.data?.message || ta("error")); }
  }

  async function loadAudit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    try { const params=Object.fromEntries(Object.entries(auditFilter).filter(([,value])=>value!=="")); const response=await platformApi.get<{data:BillingAuditRow[]}>('/bunny-usage/audit',{params}); setAuditRows(response.data.data); setAuditLoaded(true); }
    catch (error:any) { toast.error(error?.response?.data?.message || ta("error")); }
  }

  return <SuperAdminGuard><AppPage maxWidth="full"><div dir={locale === "ar" ? "rtl" : "ltr"} className="space-y-5">
    <AppPageHeader title={t.title} description={t.description} actions={<AppButton variant="outline" size="sm" onClick={() => void load()} disabled={busy}><RefreshCw className="h-4 w-4"/>{t.refresh}</AppButton>} />
    <nav aria-label="Bunny" className="flex gap-2 overflow-x-auto rounded-xl border border-border bg-card p-2">
      {[["usage", "الفوترة والاستهلاك"], ["videos", "استهلاك الفيديوهات"], ["wallets", "أرصدة التنانت"], ["center", "مركز Bunny"], ["settings", "إعدادات Bunny"]].map(([id, label]) => <button key={id} type="button" onClick={() => setActiveTab(id)} aria-current={activeTab === id ? "page" : undefined} className={`shrink-0 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${activeTab === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>{label}</button>)}
    </nav>
    {activeTab === "videos" ? <BunnyBillingPage /> : activeTab === "wallets" ? <BillingWalletsPage /> : activeTab === "center" ? <BunnyCenterPage /> : activeTab === "settings" ? <BunnySettingsPage /> : <>
    {liveAccount && <section className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">بيانات حساب Bunny المباشرة</h2><span className="text-xs text-muted-foreground">{liveAccount.period.from} — {liveAccount.period.to} · {liveAccount.source}</span></div><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5"><Metric label="إجمالي رسوم الشهر" value={`${liveAccount.account.month_charges} ${liveAccount.currency}`} quality="Bunny API"/><Metric label="تكلفة نقل البيانات" value={`${liveAccount.account.account_traffic_cost} ${liveAccount.currency}`} quality="Bunny API"/><Metric label="تكلفة التخزين" value={`${liveAccount.account.storage_cost} ${liveAccount.currency}`} quality="Bunny API"/><Metric label="نقل البيانات لكل الحساب" value={`${liveAccount.account.all_pull_zones_bandwidth_bytes.toLocaleString()} bytes`} quality="Bunny API"/><Metric label="Stream delivery zone" value={liveAccount.stream_pull_zone ? `${liveAccount.stream_pull_zone.name || liveAccount.stream_pull_zone.id}: ${liveAccount.stream_pull_zone.cost} ${liveAccount.currency}` : "غير متاح"} quality={liveAccount.stream_pull_zone ? `${liveAccount.stream_pull_zone.bandwidth_gb} GB` : undefined}/></div><p className="mt-3 text-xs text-muted-foreground">{liveAccount.note}</p></section>}
    <section className="grid gap-4 rounded-2xl border border-border bg-card p-4 lg:grid-cols-[1fr_2fr]">
      <div className="rounded-xl border border-primary/30 bg-primary/5 p-4"><div className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-5 w-5"/>{t.mode}</div><p className="mt-3 text-2xl font-bold">{data?.charging_mode === "live" ? t.live : t.shadow}</p>{data?.charging_mode !== "live" ? <div className="mt-3 space-y-2"><input value={confirmation} onChange={(e) => setConfirmation(e.target.value)} className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm" placeholder="ENABLE LIVE BUNNY BILLING"/><AppButton onClick={() => void setMode("live")} className="w-full">{t.switchLive}</AppButton></div> : <AppButton variant="outline" className="mt-3 w-full" onClick={() => void setMode("shadow")}>{t.switchShadow}</AppButton>}</div>
      <div className="rounded-xl border border-border p-4"><h2 className="font-semibold">{t.reconciliation}</h2><p className="mt-1 text-xs text-muted-foreground">{t.maxHold}: {data?.max_hold_hours ?? 72}h</p><div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3"><Metric label={t.accountBalance} value={data?.account_billing?.Balance ?? t.notConfigured} quality={data?.account_billing?.data_quality}/><Metric label={t.accountCharges} value={data?.account_billing?.ThisMonthCharges ?? t.notConfigured} quality={data?.account_billing?.data_quality}/><Metric label={t.accountBandwidth} value={data?.account_billing?.MonthlyBandwidthUsed ?? t.notConfigured} quality={data?.account_billing?.data_quality}/><Metric label={t.accountStorage} value={data?.account_billing?.MonthlyChargesStorage ?? t.notConfigured} quality={data?.account_billing?.data_quality}/><Metric label={t.walletLiabilities} value={(data?.wallet_liabilities ?? []).map((x) => `${x.balance_total} ${x.currency}`).join(" · ") || t.notConfigured} quality="exact"/></div><p className="mt-3 text-xs text-amber-700">{t.storageUnavailable}</p>{data?.reconciliation_runs?.slice(0, 4).map((run, i) => <div key={i} className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 p-3 text-sm"><span>{run.billing_period || "—"}</span><span className={run.status === "reconciled" ? "text-emerald-600" : "text-amber-600"}>{run.status === "reconciled" ? t.reconciliationOk : t.held}</span><span>{run.bandwidth_variance_bytes ?? "—"} bytes</span><span>{t.systemStorage}: {run.expected_storage_bytes ?? "—"} bytes</span><span>{t.accountStorage}: {run.account_storage_bytes ?? t.notConfigured}</span></div>)}</div>
    </section>
    <section className="rounded-2xl border border-border bg-card p-4"><h2 className="mb-3 font-semibold">{t.tenants}</h2><div className="space-y-3">{data?.tenants.map((tenant) => <article key={tenant.id} className="rounded-xl border border-border p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-semibold">{tenant.name}</h3><p className="text-xs text-muted-foreground">{t.status}: {tenant.sync_status || t.notConfigured} · {t.synced}: {tenant.last_synced_at || "—"}</p><p className="mt-1 text-xs">{ta("balance")}: {tenant.wallet_balance} {tenant.wallet_currency} ? {ta("charges")}: {tenant.charges.map((charge)=>`${charge.total} ${charge.currency}`).join(", ") || "0"}</p><div className="mt-2 flex flex-wrap items-center gap-2"><label className="text-xs">{t.tenantMode}<select value={tenantModes[tenant.id] ?? tenant.charging_mode} onChange={(event) => setTenantModes((current) => ({ ...current, [tenant.id]: event.target.value }))} className="ms-2 h-8 rounded border border-input bg-background px-2"><option value="shadow">{t.shadow}</option><option value="live">{t.live}</option><option value="inherit">{t.inherit}</option></select></label><AppButton size="sm" variant="outline" onClick={() => void setMode((tenantModes[tenant.id] ?? tenant.charging_mode) as "shadow" | "live" | "inherit", tenant.id)}>{t.saveTenantMode}</AppButton></div></div>{tenant.active_violations.length > 0 && <span className="flex items-center gap-1 rounded-full bg-destructive/10 px-3 py-1 text-xs text-destructive"><AlertTriangle className="h-3.5 w-3.5"/>{t.violations}: {tenant.active_violations.map((v) => v.feature).join(", ")}</span>}</div><div className="mt-3 grid gap-2 md:grid-cols-2">{tenant.previews.map((preview) => <div key={preview.id} className="rounded-lg bg-muted/40 p-3 text-sm"><div className="flex items-center justify-between gap-2"><strong>{preview.metric}</strong><span className="rounded-full border px-2 py-0.5 text-xs">{preview.status === "charged" ? t.charged : preview.status === "ready" ? t.ready : preview.status === "shadow" ? t.shadowState : t.held}</span></div><p className="mt-1">{t.expected}: {preview.amount ?? t.notConfigured} {preview.currency || ""}</p>{preview.amount === null && Boolean(preview.calculation_inputs?.bunny_monthly_usage) && <p>{t.bunnySourceAmount}: {String(preview.calculation_inputs?.bunny_monthly_usage)} {preview.currency || "USD"}</p>}<p>{t.quality}: {preview.amount_data_quality === "exact" ? t.exact : preview.amount_data_quality === "estimated" ? t.estimated : t.notConfigured} · {t.period}: {preview.billing_period}</p><p>{t.unitsQuality}: {preview.units_data_quality === "exact" ? t.exact : t.estimated} · Units: {preview.units}</p>{preview.markup_percent && <p>{ta("margin")}: {preview.markup_percent}%</p>}{preview.hold_reason && <p className="mt-1 text-amber-700">{t.hold}: {preview.hold_reason}</p>}{(preview.status === "held" || preview.status === "shadow") && <AppButton size="sm" variant="outline" className="mt-2" onClick={() => void recheck(preview)}>{ta("release")}</AppButton>}<details className="mt-2"><summary className="cursor-pointer text-xs font-medium">{t.evidence}</summary><AppButton size="sm" variant="outline" className="mt-2" onClick={() => void loadEvidence(preview)}>{t.rawSnapshot}</AppButton>{Boolean(evidence[preview.id]) && <pre className="mt-2 max-h-80 overflow-auto rounded bg-background p-2 text-[10px]" dir="ltr">{JSON.stringify(evidence[preview.id], null, 2)}</pre>}</details>{preview.held_since && <p className="text-xs text-muted-foreground"><Clock3 className="me-1 inline h-3 w-3"/>{preview.held_since} UTC</p>}</div>)}</div></article>)}</div>{data?.tenants.length === 0 && <p className="text-sm text-muted-foreground">{t.empty}</p>}</section>
    <section className="grid gap-4 xl:grid-cols-2">
      <form onSubmit={saveStorageMode} className="space-y-3 rounded-2xl border border-border bg-card p-4"><h2 className="font-semibold">{ta("storagePricing")}</h2><p className="text-xs text-muted-foreground">{ta("storagePricingHelp")}</p><label className="block text-sm">{ta("tenantScope")}<select value={pricingTenant} onChange={(event)=>setPricingTenant(event.target.value)} className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3"><option value="">{ta("globalScope")}</option>{data?.tenants.map((tenant)=><option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}</select></label><label className="block text-sm">{ta("storagePricing")}<select value={storageMode} onChange={(event)=>setStorageMode(event.target.value as Dashboard["storage_pricing_mode"])} className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3"><option value="held">{ta("storageModeHeld")}</option><option value="library_storage_usage">{ta("storageModeLibrary")}</option><option value="bundled_in_bandwidth">{ta("storageModeBundled")}</option></select></label><AppButton type="submit">{ta("saveStorageMode")}</AppButton></form>
      <form onSubmit={savePrice} className="space-y-3 rounded-2xl border border-border bg-card p-4"><h2 className="font-semibold">{t.pricing}</h2><label className="block text-sm">{t.pricingScope}<select value={pricingTenant} onChange={(e) => setPricingTenant(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3"><option value="">{t.allTenants}</option>{data?.tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}</select></label><label className="block text-sm">{t.metric}<select value={metric} onChange={(e) => setMetric(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3"><option value="bunny_monthly_usage_amount">{t.monthlyUsage}</option><option value="storage">Storage</option></select></label><div className="grid grid-cols-2 gap-3"><Field label={t.unitPrice} value={unitPrice} setValue={setUnitPrice}/><Field label={t.markup} value={markup} setValue={setMarkup}/><Field label={t.currency} value={currency} setValue={setCurrency}/><Field label={t.unit} value={unit} setValue={setUnit}/></div><AppButton type="submit">{t.save}</AppButton></form>
      <form onSubmit={saveMapping} className="space-y-3 rounded-2xl border border-border bg-card p-4"><h2 className="font-semibold">GeoTrafficDistribution region mapping · {t.estimated}</h2><div className="grid gap-3 md:grid-cols-2"><Field label={t.geo} value={geoKey} setValue={setGeoKey}/><Field label={t.region} value={region} setValue={setRegion}/></div><Field label={t.reference} value={mappingSource} setValue={setMappingSource}/><p className="text-xs text-muted-foreground">Only set a confirmation source after Bunny confirms the mapping. Unconfirmed derived costs stay estimated.</p><AppButton type="submit">{t.saveRegion}</AppButton><div className="space-y-1">{data?.region_mappings.map((mapping, i) => <p key={i} className="text-xs">{mapping.geo_key} → {mapping.billing_region} ({mapping.mapping_status})</p>)}</div></form>
      <form onSubmit={checkInvoice} className="space-y-3 rounded-2xl border border-border bg-card p-4"><h2 className="font-semibold">{t.invoice}</h2><div className="grid grid-cols-2 gap-3"><Field label={t.period} value={invoicePeriod} setValue={setInvoicePeriod}/><Field label={t.pullZone} value={pullZone} setValue={setPullZone}/><Field label={t.amount} value={invoiceAmount} setValue={setInvoiceAmount}/><Field label={t.currency} value={currency} setValue={setCurrency}/></div><AppButton type="submit">{t.check}</AppButton><p className="text-xs text-muted-foreground">Current UTC monthly Billing Summary only; historical invoice comparisons require retained snapshots for that month.</p></form>
    </section>
    <section className="rounded-2xl border border-border bg-card p-4"><h2 className="mb-3 font-semibold">{t.alert}</h2>{data?.alerts.map((alert, i) => <p key={i} className="border-b border-border py-2 text-sm">{alert.severity} · {alert.message}</p>)}</section>
    <section className="rounded-2xl border border-border bg-card p-4"><h2 className="mb-3 font-semibold">{ta("pricingHistory")}</h2>{data?.pricing_versions.length?<div className="overflow-x-auto"><table className="w-full min-w-[700px] text-sm"><thead><tr><th className="p-2 text-start">{t.metric}</th><th className="p-2 text-start">{t.tenant}</th><th className="p-2 text-start">{t.unitPrice}</th><th className="p-2 text-start">{t.markup}</th><th className="p-2 text-start">{ta("effectiveFrom")}</th><th className="p-2 text-start">{ta("effectiveTo")}</th></tr></thead><tbody>{data.pricing_versions.map((version:any)=><tr key={version.id} className="border-t"><td className="p-2">{version.metric}</td><td className="p-2">{version.tenant?.name??t.allTenants}</td><td className="p-2">{version.unit_price} {version.currency}/{version.unit}</td><td className="p-2">{version.markup_percent}%</td><td className="p-2">{version.effective_from}</td><td className="p-2">{version.effective_to??"?"}</td></tr>)}</tbody></table></div>:<p className="text-sm text-muted-foreground">{t.notConfigured}</p>}</section>
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{ta("auditLog")}</h2><AppButton variant="outline" size="sm" onClick={()=>void loadAudit()}>{ta("auditLoad")}</AppButton></div><form onSubmit={loadAudit} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5"><label className="text-xs">{ta("auditActorId")}<input inputMode="numeric" value={auditFilter.actor_id} onChange={(event)=>setAuditFilter({...auditFilter,actor_id:event.target.value})} className="mt-1 h-10 w-full rounded border bg-background px-2"/></label><label className="text-xs">{ta("auditTenantId")}<input inputMode="numeric" value={auditFilter.tenant_id} onChange={(event)=>setAuditFilter({...auditFilter,tenant_id:event.target.value})} className="mt-1 h-10 w-full rounded border bg-background px-2"/></label><label className="text-xs">{ta("action")}<input value={auditFilter.action} onChange={(event)=>setAuditFilter({...auditFilter,action:event.target.value})} className="mt-1 h-10 w-full rounded border bg-background px-2"/></label><label className="text-xs">{ta("auditFrom")}<input type="date" value={auditFilter.from} onChange={(event)=>setAuditFilter({...auditFilter,from:event.target.value})} className="mt-1 h-10 w-full rounded border bg-background px-2"/></label><label className="text-xs">{ta("auditTo")}<input type="date" value={auditFilter.to} onChange={(event)=>setAuditFilter({...auditFilter,to:event.target.value})} className="mt-1 h-10 w-full rounded border bg-background px-2"/></label><AppButton type="submit" className="sm:col-span-2 lg:col-span-5">{ta("searchAudit")}</AppButton></form>{auditLoaded&&auditRows.length===0&&<p className="py-4 text-center text-sm text-muted-foreground">{ta("auditEmpty")}</p>}{auditRows.length>0&&<div className="overflow-x-auto"><table className="w-full min-w-[760px] text-sm"><thead><tr><th className="p-2 text-start">{ta("date")}</th><th className="p-2 text-start">{ta("actor")}</th><th className="p-2 text-start">{ta("tenant")}</th><th className="p-2 text-start">{ta("action")}</th><th className="p-2 text-start">{ta("auditSubject")}</th><th className="p-2 text-start">{ta("auditDetails")}</th></tr></thead><tbody>{auditRows.map((row)=><tr key={row.id} className="border-t"><td className="p-2">{row.created_at}</td><td className="p-2">{row.actor_name??row.actor_id}</td><td className="p-2">{row.tenant_name??row.tenant_id??"?"}</td><td className="p-2">{row.action}</td><td className="p-2">{row.subject_type} #{row.subject_id??"?"}</td><td className="max-w-80 truncate p-2 font-mono text-xs" title={typeof row.data==="string"?row.data:JSON.stringify(row.data)}>{typeof row.data==="string"?row.data:JSON.stringify(row.data)}</td></tr>)}</tbody></table></div>}</section>
    </>}
  </div></AppPage></SuperAdminGuard>;
}

function Metric({ label, value, quality }: { label: string; value: unknown; quality?: string }) { return <div className="rounded-lg bg-muted/40 p-3 text-xs"><span className="text-muted-foreground">{label}</span><p className="mt-1 font-semibold">{String(value)}</p>{quality && <span className="text-[10px] text-muted-foreground">{quality}</span>}</div>; }

function Field({ label, value, setValue }: { label: string; value: string; setValue: (value: string) => void }) { return <label className="block text-sm">{label}<input value={value} onChange={(event) => setValue(event.target.value)} className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3"/></label>; }
