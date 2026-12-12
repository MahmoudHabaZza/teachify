"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations, useLocale } from "next-intl";
import Link from "next/link";
import { AlertCircle, ArrowDownToLine, Clock3, CreditCard, Database, Eye, Gauge, HardDrive, RefreshCw, Wallet } from "lucide-react";
import api from "@/services/api/axios";
import { AppButton, AppDialog, AppDialogContent, AppDialogDescription, AppDialogHeader, AppDialogTitle, AppPage, AppPageHeader } from "@/components/ui";

type Quality = "exact" | "estimated" | "unavailable" | null;
type Metric = { value: string; quality: Quality; method: string; unit?: string };
type Daily = { date: string; metrics: Record<string, Metric | Record<string, Metric>> };
type Video = { guid: string; title: string; thumbnail: string; duration_seconds: number; file_size_bytes: string; views: string; watch_time_seconds: string; bandwidth_bytes: string; bandwidth_quality: Quality; bandwidth_method: string; cost: string; cost_quality: Quality; uploaded_at: string | null; status: string | null };
type Dashboard = {
  wallet: { balance: string; currency: string }; charging_mode: string; storage_pricing_mode: string;
  wallet_policy: { low_balance_threshold: string; low_balance: boolean; zero_balance_policy: string; zero_balance_grace_days: number; zero_balance_grace_restriction: string | null; zero_balance_since: string | null; overdue_restriction: string | null; alerts: Array<{ alert_type: string; message: string }> };
  stats: Record<string, string | Quality | null>;
  charts: { daily: Daily[]; quality: Record<string, Quality> };
  previews: Array<{ id: number; metric: string; amount: string | null; amount_data_quality: Quality; units_data_quality: Quality; currency: string | null; status: string; hold_reason: string | null; calculation_inputs: Record<string, unknown> }>;
  transactions: Array<{ id: number; type: string; amount: string; balance_after: string; currency: string; reference: string | null; reason: string | null; created_at: string | null; receipt_url: string | null; statement_url: string | null; meta: Record<string, string> }>;
  invoices: Array<{ number: string; billing_period: string; currency: string; total: string; paid_amount: string; due_at: string; status: string; pdf_url: string; statement_url: string }>;
  postpaid: { trusted: boolean; credit_limit: string; outstanding: string; grace_days: number; restriction: string | null };
  freshness: { last_synced_at: string | null; status: string | null; quality: string; basis: string };
  range: { from: string; to: string };
};
type VideoResult = { data: Video[]; pagination: { current_page: number; last_page: number; total: number }; reconciliation: { estimated_video_bytes: string; unallocated_bytes: string; exact_library_bytes: string; sum_matches: boolean; data_quality: Quality } };

const statCards = [
  ["month_spend", "monthSpend", Gauge], ["under_review", "underReview", Clock3], ["storage", "storage", HardDrive],
  ["views", "views", Eye], ["watch_time_seconds", "watchTime", Clock3], ["average_daily_cost", "averageDailyCost", CreditCard], ["estimated_days_remaining", "daysRemaining", Wallet],
] as const;

function moneyMinor(value: string): bigint {
  const [whole = "0", fraction = ""] = value.split(".");
  const negative = whole.startsWith("-");
  const major = BigInt(negative ? whole.slice(1) : whole);
  const minor = BigInt((fraction + "00").slice(0, 2));
  const total = major * 100n + minor;
  return negative ? -total : total;
}

function moneyFromMinor(value: bigint): string {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  return `${negative ? "-" : ""}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`;
}

export default function BillingUsagePage() {
  const t = useTranslations("billingUsage");
  const locale = useLocale() === "en" ? "en" : "ar";
  const [data, setData] = useState<Dashboard | null>(null);
  const [videoData, setVideoData] = useState<VideoResult | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(false);
  const [range, setRange] = useState("30");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("uploaded_at");
  const [direction, setDirection] = useState("desc");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Video | null>(null);
  const [videoDays, setVideoDays] = useState<Record<string, Record<string, { value: string; quality: Quality; method: string }>> | null>(null);

  const getRange = useCallback(() => {
    const end = new Date();
    const start = new Date(end);
    start.setUTCDate(start.getUTCDate() - (range === "7" ? 6 : range === "90" ? 89 : 29));
    return range === "custom" ? { from, to } : { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
  }, [range, from, to]);

  const load = useCallback(async () => {
    setBusy(true); setError(false);
    try {
      const filter = getRange();
      const [dashboard, videos] = await Promise.all([
        api.get<Dashboard>("/teacher/billing/usage", { params: { ...filter, locale } }),
        api.get<VideoResult>("/teacher/billing/usage/videos", { params: { ...filter, q: search, status: statusFilter, sort, direction, page, per_page: 25 } }),
      ]);
      setData(dashboard.data); setVideoData(videos.data);
    } catch { setError(true); }
    finally { setBusy(false); }
  }, [getRange, search, statusFilter, sort, direction, page, locale]);
  useEffect(() => { void load(); }, [load]);

  const daily = data?.charts.daily ?? [];
  const bandwidth = daily.map((day) => Number((day.metrics.bandwidth_statistics as Metric | undefined)?.value ?? 0));
  const views = daily.map((day) => Number((day.metrics.views as Metric | undefined)?.value ?? 0));
  const cost = daily.map((day) => {
    const metric = day.metrics.cost_preview as Record<string, Metric> | undefined;
    return Number(Object.values(metric ?? {}).reduce((sum, item) => sum + moneyMinor(item.value), 0n)) / 100;
  });
  const costSplit = useMemo(() => {
    let storage = 0n; let bandwidthCost = 0n;
    for (const day of daily) {
      const metric = day.metrics.cost_preview as Record<string, Metric> | undefined;
      for (const [subject, item] of Object.entries(metric ?? {})) {
        if (subject === "storage") storage += moneyMinor(item.value);
        if (subject === "bunny_monthly_usage_amount") bandwidthCost += moneyMinor(item.value);
      }
    }
    return { storage: moneyFromMinor(storage), bandwidth: moneyFromMinor(bandwidthCost) };
  }, [daily]);

  async function openVideo(video: Video) {
    setSelected(video); setVideoDays(null);
    try { const filter = getRange(); const response = await api.get(`/teacher/billing/usage/videos/${encodeURIComponent(video.guid)}`, { params: filter }); setVideoDays(response.data.days ?? {}); }
    catch { setVideoDays({}); }
  }
  async function download(url: string, filename: string) {
    try { const response = await api.get(url, { responseType: "blob" }); const href = URL.createObjectURL(response.data as Blob); const link = document.createElement("a"); link.href = href; link.download = filename; link.click(); URL.revokeObjectURL(href); }
    catch { setError(true); }
  }
  function number(value: unknown, maximumFractionDigits = 2) {
    if (value === null || value === undefined || value === "") return "—";
    return new Intl.NumberFormat(locale, { maximumFractionDigits }).format(Number(value));
  }
  function money(value: unknown) {
    if (value === null || value === undefined || value === "") return "—";
    const [whole = "0", fraction = ""] = String(value).split(".");
    const localizedWhole = new Intl.NumberFormat(locale).format(BigInt(whole || "0"));
    const localizedFraction = new Intl.NumberFormat(locale, { minimumIntegerDigits: 2, useGrouping: false }).format(BigInt((fraction + "00").slice(0, 2)));
    return `${localizedWhole}${locale === "ar" ? "٫" : "."}${localizedFraction}`;
  }
  function quality(metric: string): Quality { return (data?.stats[`${metric}_quality`] as Quality) ?? "unavailable"; }

  return <AppPage maxWidth="full"><div dir={locale === "ar" ? "rtl" : "ltr"} className="space-y-5">
    <AppPageHeader title={t("title")} description={t("description")} actions={<div className="flex flex-wrap gap-2"><AppButton asChild size="sm"><Link href="/teacher/billing/topups">{t("topup")}</Link></AppButton><AppButton variant="outline" size="sm" onClick={() => void load()} disabled={busy} aria-label={t("refresh")}><RefreshCw aria-hidden="true" className="h-4 w-4"/>{t("refresh")}</AppButton></div>}/>
    {error && <div role="alert" className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"><AlertCircle className="h-4 w-4"/>{t("error")}</div>}
    {data?.charging_mode === "shadow" && <div role="status" className="rounded-2xl border border-amber-400/50 bg-amber-50 p-4 text-amber-950 dark:bg-amber-950/30 dark:text-amber-100"><strong>{t("shadowTitle")}</strong><p className="mt-1 text-sm">{t("shadowText")}</p></div>}
    {data?.wallet_policy.low_balance && <div role="alert" className="rounded-xl border border-amber-400/50 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100"><strong>{t("lowBalance")}</strong> · {data.wallet_policy.low_balance_threshold} {data.wallet.currency}</div>}
    {data?.wallet_policy.zero_balance_policy !== "warn_only" && <div role="status" className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm">{t("zeroPolicy")}: {data?.wallet_policy.zero_balance_policy === "grace" ? `${t("zeroGrace")} (${data.wallet_policy.zero_balance_grace_days} days; ${data.wallet_policy.zero_balance_grace_restriction})` : data?.wallet_policy.zero_balance_policy === "block_uploads" ? t("zeroBlockUploads") : t("zeroPausePlayback")}</div>}
    {data?.wallet_policy.overdue_restriction && <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">{data.wallet_policy.overdue_restriction === "block_uploads" ? t("zeroBlockUploads") : t("zeroPausePlayback")}</div>}
    {data?.freshness.quality === "stale" && <div role="status" className="rounded-xl border border-amber-400/50 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100"><strong>{t("stale")}</strong> · {data.freshness.last_synced_at ?? t("syncPending")}</div>}
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
      <div className="flex flex-wrap items-center gap-3"><label className="text-sm">{t("range")}<select aria-label={t("range")} value={range} onChange={(event) => { setRange(event.target.value); setPage(1); }} className="ms-2 h-10 rounded-lg border border-input bg-background px-3"><option value="7">{t("last7")}</option><option value="30">{t("last30")}</option><option value="90">{t("last90")}</option><option value="custom">{t("custom")}</option></select></label>{range === "custom" && <><label className="text-sm">{t("from")}<input aria-label={t("from")} type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="ms-2 h-10 rounded-lg border border-input bg-background px-3"/></label><label className="text-sm">{t("to")}<input aria-label={t("to")} type="date" value={to} onChange={(event) => setTo(event.target.value)} className="ms-2 h-10 rounded-lg border border-input bg-background px-3"/></label></>}</div>
      <p className="text-xs text-muted-foreground"><Database aria-hidden="true" className="me-1 inline h-3 w-3"/>{t("lastSynced")}: {data?.freshness.last_synced_at ? new Date(data.freshness.last_synced_at).toLocaleString(locale, { timeZone: "UTC" }) + " UTC" : t("syncPending")} · {data?.freshness.quality === "fresh" ? t("fresh") : t("stale")}</p>
    </div>
    <p className="text-xs text-muted-foreground">{t("utcBasis")}</p>
    <p className="text-xs text-muted-foreground" role="note">{t("storageMode")}: {data?.storage_pricing_mode === "library_storage_usage" ? t("storageLibrary") : data?.storage_pricing_mode === "bundled_in_bandwidth" ? t("storageBundled") : t("storageHeld")}</p>
    <section aria-label={t("wallet")} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <article className="rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/10 to-card p-5 sm:col-span-2"><div className="flex items-center justify-between gap-3"><div><p className="text-sm text-muted-foreground">{t("wallet")}</p><p className="mt-2 text-3xl font-bold tabular-nums">{busy ? "…" : `${money(data?.wallet.balance)} ${data?.wallet.currency ?? ""}`}</p></div><Wallet aria-hidden="true" className="h-8 w-8 text-primary"/></div><QualityBadge quality="exact" label={t} method={t("walletLedgerMethod")}/></article>
      {statCards.map(([key,label,Icon]) => <article key={key} className="min-h-28 rounded-2xl border border-border bg-card p-4"><div className="flex items-center justify-between gap-2 text-sm text-muted-foreground"><span>{t(label)}</span><Icon aria-hidden="true" className="h-4 w-4"/></div><p className="mt-3 text-xl font-semibold tabular-nums">{busy ? "…" : ["month_spend", "under_review", "average_daily_cost"].includes(key) ? money(data?.stats[key]) : number(data?.stats[key], key === "storage" ? 0 : 2)}{key === "storage" ? " B" : key === "watch_time_seconds" ? " s" : key === "estimated_days_remaining" ? ` ${t("daysRemaining")}` : key === "views" ? "" : ` ${data?.wallet.currency ?? ""}`}</p><QualityBadge quality={key === "under_review" || key.includes("remaining") || key.includes("cost") ? "estimated" : quality(key.replace("_seconds", ""))} label={t} method={key === "under_review" ? t("expectedCostMethod") : key.includes("remaining") || key.includes("cost") ? t("estimatedMethod") : t("bunnyExactMethod")}/>{key === "under_review" && <p className="mt-1 text-xs text-amber-700">{t("expectedAmount")}</p>}</article>)}
    </section>
    <section className="grid gap-4 xl:grid-cols-2"><Chart title={t("bandwidth")} quality={"exact"} qualityLabel={t("exact")} values={bandwidth} labels={daily.map((item) => item.date)}/><Chart title={t("viewsOverTime")} quality={quality("views")} qualityLabel={t(quality("views") ?? "unavailable")} values={views} labels={daily.map((item) => item.date)}/><Chart title={t("cost")} quality="estimated" qualityLabel={t("estimated")} values={cost} labels={daily.map((item) => item.date)} currency={data?.wallet.currency}/><article className="rounded-2xl border border-border bg-card p-4"><div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold">{t("costSplit")}</h2><QualityBadge quality="estimated" label={t} method={t("estimatedMethod")}/></div><CreditCard aria-hidden="true" className="h-5 w-5 text-muted-foreground"/></div><div className="mt-5 grid grid-cols-2 gap-3"><div className="rounded-xl bg-muted/40 p-4"><p className="text-sm text-muted-foreground">{t("storageCost")}</p><p className="mt-2 font-semibold tabular-nums">{costSplit.storage} {data?.wallet.currency}</p></div><div className="rounded-xl bg-muted/40 p-4"><p className="text-sm text-muted-foreground">{t("bandwidthCost")}</p><p className="mt-2 font-semibold tabular-nums">{costSplit.bandwidth} {data?.wallet.currency}</p></div></div></article></section>
    <section className="rounded-2xl border border-border bg-card p-4"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">{t("videos")}</h2><p className="mt-1 text-xs text-muted-foreground">{t("reconciliation")}</p></div><div className="flex gap-2"><input aria-label={t("search")} value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder={t("search")} className="h-10 min-w-44 rounded-lg border border-input bg-background px-3 text-sm"/><label className="sr-only" htmlFor="billing-video-sort">{t("sortBy")}</label><select id="billing-video-sort" value={sort} onChange={(event)=>{setSort(event.target.value);setPage(1);}} className="h-10 rounded-lg border border-input bg-background px-2 text-sm"><option value="uploaded_at">{t("sortUploadDate")}</option><option value="title">{t("sortTitle")}</option><option value="views">{t("sortViews")}</option><option value="cost">{t("sortCost")}</option><option value="file_size_bytes">{t("sortFileSize")}</option></select><label className="sr-only" htmlFor="billing-video-direction">{t("sortDirection")}</label><select id="billing-video-direction" value={direction} onChange={(event)=>{setDirection(event.target.value);setPage(1);}} className="h-10 rounded-lg border border-input bg-background px-2 text-sm"><option value="desc">{t("descending")}</option><option value="asc">{t("ascending")}</option></select><label className="sr-only" htmlFor="billing-video-status">{t("filterStatus")}</label><select id="billing-video-status" value={statusFilter} onChange={(event)=>{setStatusFilter(event.target.value);setPage(1);}} className="h-10 max-w-32 rounded-lg border border-input bg-background px-2 text-sm"><option value="">{t("allStatuses")}</option>{Array.from(new Set(videoData?.data.map((video)=>String(video.status??"")) ?? [])).filter(Boolean).map((status)=><option key={status} value={status}>{status}</option>)}</select><AppButton variant="outline" size="sm" onClick={() => void download(`/teacher/billing/usage/videos?${new URLSearchParams({ ...getRange(), q: search, status: statusFilter, sort, direction, format: "csv" })}`, "billing-videos.csv")}><ArrowDownToLine aria-hidden="true" className="h-4 w-4"/>{t("csv")}</AppButton></div></div>
      {busy && !videoData ? <div className="grid gap-3 md:grid-cols-3" aria-label={t("loading")}>{[1,2,3].map((item)=><div key={item} className="h-20 animate-pulse rounded-xl bg-muted"/>)}</div> : videoData?.data.length ? <><div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-sm"><thead className="bg-muted/40 text-xs text-muted-foreground"><tr>{[t("titleColumn"),t("duration"),t("fileSize"),t("viewsColumn"),t("watchTimeColumn"),t("bandwidthColumn"),t("costColumn"),t("uploadDate"),t("statusColumn")].map((heading)=><th key={heading} scope="col" className="p-3 text-start">{heading}</th>)}</tr></thead><tbody>{videoData.data.map((video)=><tr key={video.guid} tabIndex={0} role="button" onClick={()=>void openVideo(video)} onKeyDown={(event)=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();void openVideo(video);}}} className="cursor-pointer border-t border-border/70 hover:bg-muted/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"><td className="p-3"><span className="flex items-center gap-3">{/^https?:\/\//i.test(video.thumbnail)?<img src={video.thumbnail} alt="" className="h-10 w-16 rounded object-cover"/>:<span aria-hidden="true" className="h-10 w-16 rounded bg-muted"/>}<span className="max-w-52 truncate font-medium">{video.title}</span></span></td><td className="p-3 tabular-nums">{number(video.duration_seconds,0)} s</td><td className="p-3 tabular-nums">{number(video.file_size_bytes,0)} B</td><td className="p-3 tabular-nums">{number(video.views,0)}</td><td className="p-3 tabular-nums">{number(video.watch_time_seconds,0)} s</td><td className="p-3 tabular-nums">{number(video.bandwidth_bytes,0)} B <QualityBadge quality={video.bandwidth_quality} label={t} method={video.bandwidth_method}/></td><td className="p-3 tabular-nums">{money(video.cost)} {data?.wallet.currency}<QualityBadge quality={video.cost_quality} label={t} method={t("estimatedMethod")}/></td><td className="p-3">{video.uploaded_at?new Date(video.uploaded_at).toLocaleDateString(locale):"—"}</td><td className="p-3">{video.status??"—"}</td></tr>)}</tbody></table></div><div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-sm"><span>{t("reconciliation")} · {number(videoData.reconciliation.estimated_video_bytes,0)} + {number(videoData.reconciliation.unallocated_bytes,0)} = {number(videoData.reconciliation.exact_library_bytes,0)} B</span><div className="flex gap-2"><AppButton size="sm" variant="outline" disabled={page<=1||busy} onClick={()=>setPage((current)=>current-1)}>{t("previous")}</AppButton><span>{t("page")} {videoData.pagination.current_page} {t("of")} {videoData.pagination.last_page}</span><AppButton size="sm" variant="outline" disabled={page>=videoData.pagination.last_page||busy} onClick={()=>setPage((current)=>current+1)}>{t("next")}</AppButton></div></div></> : <p className="py-10 text-center text-sm text-muted-foreground">{t("noVideos")}</p>}
    </section>
    <section className="grid gap-4 xl:grid-cols-2"><article className="rounded-2xl border border-border bg-card p-4"><h2 className="mb-3 font-semibold">{t("transactions")}</h2>{data?.transactions.length?<div className="overflow-x-auto"><table className="w-full min-w-[620px] text-sm"><thead className="bg-muted/40 text-xs"><tr><th className="p-2 text-start">{t("date")}</th><th className="p-2 text-start">{t("type")}</th><th className="p-2 text-start">{t("reference")}</th><th className="p-2 text-start">{t("amount")}</th><th className="p-2 text-start">{t("details")}</th></tr></thead><tbody>{data.transactions.map((row)=><tr key={row.id} className="border-t border-border"><td className="p-2">{row.created_at?new Date(row.created_at).toLocaleString(locale):"—"}</td><td className="p-2">{row.type==="usage_charge"?(data.charging_mode==="shadow"?t("preview"):t("charged")):row.type}</td><td className="p-2 font-mono text-xs">{row.reference??"—"}</td><td className="p-2 tabular-nums">{row.amount} {row.currency}</td><td className="flex gap-2 p-2">{row.receipt_url&&<button className="text-primary underline" onClick={()=>void download(row.receipt_url!,`${row.reference??"receipt"}.pdf`)}>{t("receipt")}</button>}{row.statement_url&&<Link className="text-primary underline" href={`${row.statement_url}?locale=${locale}`}>{t("statement")}</Link>}</td></tr>)}</tbody></table></div>:<p className="py-6 text-center text-sm text-muted-foreground">{t("noTransactions")}</p>}</article>
      <article className="rounded-2xl border border-border bg-card p-4"><h2 className="mb-3 font-semibold">{t("invoices")}</h2>{data?.invoices.length?<div className="space-y-2">{data.invoices.map((invoice)=><div key={invoice.number} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/30 p-3 text-sm"><div><strong>{invoice.number}</strong><p className="text-xs text-muted-foreground">{t("period")}: {invoice.billing_period} · {t("due")}: {invoice.due_at?new Date(invoice.due_at).toLocaleDateString(locale):"—"} · {invoice.status}</p></div><div className="flex items-center gap-3"><span className="tabular-nums">{invoice.total} {invoice.currency}</span><button className="text-primary underline" onClick={()=>void download(`${invoice.pdf_url}&locale=${locale}`,`${invoice.number}.pdf`)}>{t("download")}</button><Link href={`${invoice.statement_url}?format=csv`} className="text-primary underline">CSV</Link></div></div>)}</div>:<p className="py-6 text-center text-sm text-muted-foreground">{t("noInvoices")}</p>}{data?.postpaid.trusted&&<div className="mt-4 rounded-xl border border-border p-3 text-sm">{t("creditLimit")}: {data.postpaid.credit_limit} {data.wallet.currency} · {t("outstanding")}: {data.postpaid.outstanding} {data.wallet.currency}{data.postpaid.restriction&&<p className="mt-2 text-amber-700">{t("restriction")}: {data.postpaid.restriction}</p>}</div>}<Link className="mt-4 inline-block text-sm text-primary underline" href="/teacher/billing/topups">{t("topups")}</Link></article></section>
    <AppDialog open={Boolean(selected)} onOpenChange={(open)=>{if(!open){setSelected(null);setVideoDays(null);}}}><AppDialogContent className="max-w-2xl"><AppDialogHeader><AppDialogTitle>{selected?.title}</AppDialogTitle><AppDialogDescription>{t("dayByDay")}</AppDialogDescription></AppDialogHeader><div className="max-h-[65vh] overflow-auto">{videoDays===null?<p className="p-6 text-sm">{t("loading")}</p>:Object.keys(videoDays).length?<table className="w-full text-sm"><thead><tr><th className="p-2 text-start">{t("date")}</th><th className="p-2 text-start">{t("viewsColumn")}</th><th className="p-2 text-start">{t("watchTimeColumn")}</th><th className="p-2 text-start">{t("bandwidthColumn")}</th><th className="p-2 text-start">{t("costColumn")}</th></tr></thead><tbody>{Object.entries(videoDays).map(([date,metrics])=><tr key={date} className="border-t border-border"><td className="p-2">{date}</td><td className="p-2">{metrics.views?.value??"—"}</td><td className="p-2">{metrics.watch_time?.value??"—"}</td><td className="p-2">{metrics.bandwidth_estimated?.value??"—"}</td><td className="p-2">{money(metrics.cost_estimated?.value)} {data?.wallet.currency} <QualityBadge quality={metrics.cost_estimated?.quality ?? "unavailable"} label={t} method={metrics.cost_estimated?.method ?? t("estimatedMethod")}/></td></tr>)}</tbody></table>:<p className="p-6 text-sm">{t("empty")}</p>}</div></AppDialogContent></AppDialog>
  </div></AppPage>;
}

function QualityBadge({ quality, label, method }: { quality: Quality; label: (key: string) => string; method: string }) {
  if (!quality) return null;
  const style = quality === "exact" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : quality === "estimated" ? "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200" : "border-muted-foreground/30 bg-muted text-muted-foreground";
  return <span title={`${label(quality)}: ${method}`} className={`ms-1 inline-flex rounded-full border px-2 py-0.5 align-middle text-[10px] font-medium ${style}`}>{label(quality)}</span>;
}

function Chart({ title, values, labels, quality, qualityLabel, currency }: { title: string; values: number[]; labels: string[]; quality: Quality; qualityLabel: string; currency?: string }) {
  const max = Math.max(1, ...values);
  const points = values.map((value,index)=>`${values.length<2?0:index*100/(values.length-1)},${96-value*84/max}`).join(" ");
  return <article className="rounded-2xl border border-border bg-card p-4"><div className="flex items-start justify-between gap-2"><h2 className="font-semibold">{title}</h2><span className="rounded-full border px-2 py-0.5 text-xs">{qualityLabel}</span></div>{values.length?<><svg viewBox="0 0 100 100" role="img" aria-label={`${title}, ${qualityLabel}`} className="mt-4 h-36 w-full overflow-visible"><title>{title} · {qualityLabel}</title><line x1="0" y1="96" x2="100" y2="96" stroke="currentColor" opacity=".18"/><polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.8" className="text-primary" vectorEffect="non-scaling-stroke"/><g>{values.map((value,index)=><circle key={index} cx={values.length<2?0:index*100/(values.length-1)} cy={96-value*84/max} r="1.2" fill="currentColor" className="text-primary"><title>{labels[index]}: {new Intl.NumberFormat().format(value)} {currency??""}</title></circle>)}</g></svg><div className="flex justify-between text-[10px] text-muted-foreground"><span>{labels[0]}</span><span>{labels.at(-1)}</span></div></>:<p className="py-8 text-center text-sm text-muted-foreground">—</p>}</article>;
}
