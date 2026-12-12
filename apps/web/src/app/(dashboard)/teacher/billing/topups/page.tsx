"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AppButton, AppPage, AppPageHeader } from "@/components/ui";
import { RefreshCw } from "lucide-react";
import api from "@/services/api/axios";
import { toast } from "sonner";

type BillingData = {
  wallet: { balance: string; currency: string };
  methods: Array<{ method: string; enabled: boolean }>;
  transfer_details: Array<{ method: string; details: Record<string, string> }>;
  packages: Array<{ id: number; name: string; price: string; credit_amount: string; bonus_amount: string; currency: string }>;
  requests: Array<{ id: number; reference: string; method: string; status: string; claimed_amount: string; received_amount: string | null; currency: string; review_reason: string | null }>;
  receipts: Array<{ id: number; receipt_number: string; method: string; reference: string; url: string }>;
  invoices: Array<{ id: number; number: string; billing_period: string; currency: string; total: string; paid_amount: string; due_amount: string; status: string }>;
};

const translationKeys = ["title", "balance", "transfer", "method", "amount", "transaction", "date", "receipt", "submit", "voucher", "redeem", "package", "none", "requests", "invoices", "receipts", "download", "downloadCsv", "pay", "gateway", "fee", "total", "loading", "unavailable", "success", "error", "invoiceId", "currency", "refresh", "fileHelp", "invalidFile", "invalidAmount", "empty", "lastUpdated"] as const;

export default function BillingTopupsPage() {
  const locale = useLocale() === "en" ? "en" : "ar";
  const translations = useTranslations("billingTopups");
  const t = Object.fromEntries(translationKeys.map((key) => [key, translations(key)])) as Record<(typeof translationKeys)[number], string>;
  const [data, setData] = useState<BillingData | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [method, setMethod] = useState("instapay");
  const [packageId, setPackageId] = useState("");
  const [invoiceId, setInvoiceId] = useState("");
  const [amount, setAmount] = useState("");
  const [transaction, setTransaction] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [file, setFile] = useState<File | null>(null);
  const [voucher, setVoucher] = useState("");
  const [gatewayQuote, setGatewayQuote] = useState<{ url: string; fee: string; total: string; currency: string } | null>(null);

  const load = useCallback(async () => { setLoading(true); setLoadError(false); try { setData((await api.get<BillingData>("/teacher/billing/topups", { params: { locale } })).data); setLastUpdated(new Date().toISOString()); } catch { setLoadError(true); toast.error(t.error); } finally { setLoading(false); } }, [t.error, locale]);
  useEffect(() => { void load(); }, [load]);
  const selectedPackage = data?.packages.find((item) => String(item.id) === packageId);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!/^(?:\d+)(?:\.\d{1,2})?$/.test(amount) || BigInt(amount.replace(".", "").replace(/^0+/, "") || "0") <= 0n) return toast.error(t.invalidAmount);
    if (!file || file.size > 10 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(file.type)) return toast.error(t.invalidFile);
    const body = new FormData();
    body.set("method", method); body.set("claimed_amount", amount); body.set("currency", data?.wallet.currency ?? "EGP");
    body.set("transaction_number", transaction); body.set("transferred_at", date); body.set("receipt", file);
    if (packageId) body.set("package_id", packageId);
    if (invoiceId) body.set("invoice_id", invoiceId);
    setBusy(true);
    try { await api.post("/teacher/billing/topups/manual", body); toast.success(t.success); setAmount(""); setTransaction(""); setFile(null); await load(); }
    catch { toast.error(t.error); } finally { setBusy(false); }
  }

  async function redeem(event: FormEvent) { event.preventDefault(); setBusy(true); try { await api.post("/teacher/billing/topups/vouchers/redeem", { code: voucher }); setVoucher(""); await load(); toast.success(t.success); } catch { toast.error(t.error); } finally { setBusy(false); } }
  async function checkout() {
    setBusy(true);
    try {
      const response = await api.post("/teacher/billing/topups/gateway", { amount, currency: data?.wallet.currency, package_id: packageId ? Number(packageId) : undefined });
      const result = response.data as { checkout_url: string; fee_amount: string; charged_amount: string; currency: string };
      setGatewayQuote({ url: result.checkout_url, fee: result.fee_amount, total: result.charged_amount, currency: result.currency });
    } catch { toast.error(t.error); } finally { setBusy(false); }
  }
  async function download(path: string, name: string) {
    try { const response = await api.get(path, { responseType: "blob" }); const href = URL.createObjectURL(response.data as Blob); const anchor = document.createElement("a"); anchor.href = href; anchor.download = name; anchor.click(); URL.revokeObjectURL(href); }
    catch { toast.error(t.error); }
  }

  return <AppPage maxWidth="full"><div dir={locale === "ar" ? "rtl" : "ltr"} className="space-y-5">
    <AppPageHeader title={t.title} description={`${t.balance}: ${data?.wallet.balance ?? "—"} ${data?.wallet.currency ?? ""}`} actions={<AppButton variant="outline" size="sm" onClick={() => void load()} disabled={loading}><RefreshCw className="h-4 w-4"/>{t.refresh}</AppButton>} />
    {lastUpdated && <p className="text-xs text-muted-foreground">{t.lastUpdated}: {new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(lastUpdated))}</p>}
    {loading && !data && <div role="status" aria-live="polite" className="grid gap-4 lg:grid-cols-2"><div className="h-64 animate-pulse rounded-2xl bg-muted"/><div className="h-64 animate-pulse rounded-2xl bg-muted"/></div>}
    {loadError && !data && <section role="alert" className="rounded-xl border border-destructive/40 p-4 text-sm">{t.error}<AppButton className="ms-3" variant="outline" size="sm" onClick={() => void load()}>{t.refresh}</AppButton></section>}
    {data && <>
    {gatewayQuote && <section className="rounded-2xl border border-primary/30 bg-primary/5 p-5"><p>{t.fee}: {gatewayQuote.fee} {gatewayQuote.currency}</p><p className="font-semibold">{t.total}: {gatewayQuote.total} {gatewayQuote.currency}</p><a className="mt-3 inline-flex rounded-lg bg-primary px-4 py-2 text-primary-foreground" href={gatewayQuote.url}>{t.gateway}</a></section>}
    <section className="grid gap-4 lg:grid-cols-2">
      <form onSubmit={submit} className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <h2 className="font-semibold">{t.transfer}</h2>
        <div className="grid gap-2 sm:grid-cols-3">{data?.transfer_details.map((item) => <div key={item.method} className="rounded-xl bg-muted/50 p-3 text-sm"><strong>{item.method}</strong>{Object.entries(item.details).map(([key, value]) => <p key={key}>{key}: {value}</p>)}</div>)}</div>
        <label className="block text-sm">{t.method}<select value={method} onChange={(e) => setMethod(e.target.value)} className="mt-1 h-10 w-full rounded-lg border bg-background px-3">{data?.transfer_details.map((item) => <option key={item.method} value={item.method}>{item.method}</option>)}</select></label>
        <label className="block text-sm">{t.package}<select value={packageId} onChange={(e) => { setPackageId(e.target.value); const pkg = data?.packages.find((row) => String(row.id) === e.target.value); if (pkg) setAmount(pkg.price); }} className="mt-1 h-10 w-full rounded-lg border bg-background px-3"><option value="">{t.none}</option>{data?.packages.map((pkg) => <option key={pkg.id} value={pkg.id}>{pkg.name}: {pkg.price} {pkg.currency} → {pkg.credit_amount}{!/^0+(?:\.0+)?$/.test(pkg.bonus_amount) ? ` + ${pkg.bonus_amount} bonus` : ""}</option>)}</select></label>
        <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">{t.amount}<input required inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-1 h-10 w-full rounded-lg border bg-background px-3" /></label><label className="text-sm">{t.currency}<input disabled value={data?.wallet.currency ?? ""} className="mt-1 h-10 w-full rounded-lg border bg-muted px-3" /></label></div>
        <label className="block text-sm">{t.invoiceId}<select value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)} className="mt-1 h-10 w-full rounded-lg border bg-background px-3"><option value="">—</option>{data?.invoices.filter((invoice) => ["open", "partial", "overdue"].includes(invoice.status)).map((invoice) => <option key={invoice.id} value={invoice.id}>{invoice.number} · due {invoice.due_amount} {invoice.currency}</option>)}</select></label>
        <label className="block text-sm">{t.transaction}<input required value={transaction} onChange={(e) => setTransaction(e.target.value)} className="mt-1 h-10 w-full rounded-lg border bg-background px-3" /></label>
        <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">{t.date}<input required type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 h-10 w-full rounded-lg border bg-background px-3" /></label><label className="text-sm">{t.receipt}<input required type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="mt-1 block w-full text-xs"/><span className="mt-1 block text-xs text-muted-foreground">{t.fileHelp}</span></label></div>
        <AppButton type="submit" disabled={busy || !data?.methods.find((item) => item.method === "manual")?.enabled || !data?.transfer_details.length}>{t.submit}</AppButton>
        {data?.methods.find((item) => item.method === "gateway")?.enabled && <AppButton type="button" variant="outline" disabled={busy || !amount} onClick={() => void checkout()}>{t.gateway}</AppButton>}
      </form>
      <div className="space-y-4">
        {data?.methods.find((item) => item.method === "voucher")?.enabled && <form onSubmit={redeem} className="flex gap-2 rounded-2xl border border-border bg-card p-5"><input required value={voucher} onChange={(e) => setVoucher(e.target.value)} placeholder={t.voucher} className="h-10 min-w-0 flex-1 rounded-lg border bg-background px-3" /><AppButton disabled={busy}>{t.redeem}</AppButton></form>}
        <div className="rounded-2xl border border-border bg-card p-5"><h2 className="mb-3 font-semibold">{t.requests}</h2>{data?.requests.length ? data.requests.map((row) => <p key={row.id} className="border-t py-2 text-sm">{row.reference} · {row.claimed_amount} {row.currency} · {row.status}{row.received_amount ? ` · ${row.received_amount}` : ""}{row.review_reason ? ` · ${row.review_reason}` : ""}</p>) : <p className="text-sm text-muted-foreground">{t.empty}</p>}</div>
        <div className="rounded-2xl border border-border bg-card p-5"><h2 className="mb-3 font-semibold">{t.invoices}</h2>{data?.invoices.length ? data.invoices.map((invoice) => <div key={invoice.id} className="flex items-center justify-between border-t py-2 text-sm"><span>{invoice.number} · {invoice.total} {invoice.currency} · {invoice.status}</span><div className="flex gap-2"><button type="button" className="text-primary underline" onClick={() => void download(`/teacher/billing/topups/invoices/${invoice.id}?locale=${locale}`, `${invoice.number}.pdf`)}>{t.download}</button><button type="button" className="text-primary underline" onClick={() => void download(`/teacher/billing/topups/invoices/${invoice.id}?format=csv`, `${invoice.number}.csv`)}>{t.downloadCsv}</button><button type="button" className="text-primary underline" onClick={() => { setInvoiceId(String(invoice.id)); setAmount(String(invoice.due_amount)); }}>{t.pay}</button></div></div>) : <p className="text-sm text-muted-foreground">{t.empty}</p>}</div>
        <div className="rounded-2xl border border-border bg-card p-5"><h2 className="mb-3 font-semibold">{t.receipts}</h2>{data?.receipts.map((receipt) => <p key={receipt.id} className="flex justify-between border-t py-2 text-sm"><span>{receipt.receipt_number} · {receipt.reference}</span><button type="button" className="text-primary underline" onClick={() => { const url = new URL(receipt.url); void download(url.pathname + url.search, `${receipt.receipt_number}.pdf`); }}>{t.download}</button></p>)}</div>
      </div>
    </section>
    </>}
  </div></AppPage>;
}
