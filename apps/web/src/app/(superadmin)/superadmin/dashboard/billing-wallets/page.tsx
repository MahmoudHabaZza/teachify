"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useLocale } from "next-intl";
import { CircleDollarSign, History, Loader2, Plus, RefreshCw, Search, X } from "lucide-react";
import SuperAdminGuard from "@/components/auth/SuperAdminGuard";
import { AppButton, AppPage, AppPageHeader } from "@/components/ui";
import platformApi from "@/services/api/platform-axios";
import { toast } from "sonner";

type BunnyAccount = {
  balance_usd: string; this_month_charges_usd: string; traffic_charges_usd: string;
  storage_charges_usd: string; tax_charges_usd: string; vat_rate_percent: number;
  billable_bandwidth_bytes: number;
  last_recharge: { amount: number; timestamp: string | null; payer: string | null } | null;
};
type Totals = {
  allocated_usd: string; consumed_usd: string; remaining_usd: string;
  available_to_allocate_usd: string; shortfall_usd: string;
  last_charge_sync_at: string | null; currency: string;
};
type PrepaidTenant = {
  tenant_id: number; name: string; slug: string; allocated_usd: string;
  consumed_usd: string; remaining_usd: string; month_charges_usd: string;
  shortfall_usd: string; low_balance_threshold_usd: string;
  service_state: "none" | "active" | "low" | "paused";
  service_paused: boolean; last_synced_at: string | null;
  is_bunny_owner: boolean; currency: string;
};
type Snapshot = {
  bunny_account: BunnyAccount; totals: Totals; tenants: PrepaidTenant[];
  settings: { low_balance_threshold_usd: string; zero_balance_policy: string; sync_interval_minutes: number };
  attribution: { single_tenant: boolean; tenant_id: number | null; tenant_ids: number[] };
  generated_at: string;
};
type Transaction = { id: number; type: string; amount: string; balance_after: string; currency: string; reference: string | null; reason: string | null; created_by: string | null; created_at: string | null };

const copy = {
  ar: {
    title: "أرصدة التنانت المرتبطة بـ Bunny", description: "كل رصيد يُخصّص للعميل بالدولار من رصيد حساب Bunny الفعلي؛ لا يُسحب من الماستر، ويُخصم الاستهلاك تلقائيًا من رصيد العميل، ويُوقف عند النفاد حتى الشحن.",
    refresh: "تحديث من Bunny", sync: "مزامنة فاتورة Bunny", syncDone: "تمت مزامنة فاتورة Bunny مع محفظة العميل",
    search: "ابحث باسم العميل أو النطاق", tenant: "العميل", allocated: "المخصّص", consumed: "المستهلك", remaining: "المتبقي",
    bunnyBalance: "رصيد حساب Bunny الفعلي", monthCharges: "فاتورة Bunny هذا الشهر", totalAllocated: "إجمالي المخصّص للعملاء",
    totalConsumed: "إجمالي المستهلك", available: "المتاح للتخصيص", lastTopup: "آخر شحنة",
    errorLoad: "تعذر تحميل أرصدة Bunny", errorLedger: "تعذر تحميل سجل المحفظة", successCredit: "تم تخصيص الرصيد وربطه بـ Bunny",
    errorSave: "تعذر تخصيص الرصيد", allocate: "تخصيص رصيد من Bunny", amount: "المبلغ (USD)",
    maxHint: "الحد الأقصى المتاح", reason: "السبب / المرجع", reasonRequired: "اكتب سبب التخصيص (مثال: شحنة Bunny للعميل)",
    reference: "مرجع اختياري", note: "ملاحظة", save: "تخصيص الرصيد", saving: "جارٍ الحفظ…",
    history: "سجل حركات المحفظة", noEntries: "لا توجد حركات مسجلة.", choose: "اختر عميلًا لعرض محفظته",
    after: "الرصيد بعد الحركة", noName: "—", ownerBadge: "صاحب فيديوهات Bunny", usd: "USD",
    stateActive: "الخدمة تعمل", stateLow: "رصيد منخفض", statePaused: "الخدمة متوقفة",
    threshold: "حد التنبيه", shortfall: "مستحق غير مغطى", lastSync: "آخر مزامنة",
    autoSync: "مزامنة تلقائية كل",
    minutes: "دقيقة · إشعار عند انخفاض الرصيد أو نفاده · إيقاف فوري عند الصفر دون سحب من رصيد Bunny الماستر",
    stopNote: "عند نفاد رصيد العميل يتوقف التشغيل والرفع ولا يُسحب أي مبلغ من رصيد Bunny الماستر.",
    syncSummary: "تمت المزامنة: زيادة الفاتورة {delta} · خُصم {deducted}{shortfall}",
  },
  en: {
    title: "Bunny-backed tenant balances", description: "All tenant credits are allocated in USD from the live Bunny account balance; you cannot allocate more than what is available.",
    refresh: "Refresh from Bunny", sync: "Sync Bunny invoice", syncDone: "Bunny invoice synced to the tenant wallet",
    search: "Search by customer or domain", tenant: "Customer", allocated: "Allocated", consumed: "Consumed", remaining: "Remaining",
    bunnyBalance: "Live Bunny account balance", monthCharges: "Bunny invoice this month", totalAllocated: "Total allocated to tenants",
    totalConsumed: "Total consumed", available: "Available to allocate", lastTopup: "Last Bunny top-up",
    errorLoad: "Could not load Bunny balances", errorLedger: "Could not load wallet history", successCredit: "Credit allocated and linked to Bunny",
    errorSave: "Could not allocate credit", allocate: "Allocate Bunny credit", amount: "Amount (USD)",
    maxHint: "Maximum available", reason: "Reason / reference", reasonRequired: "Explain the allocation (e.g. Bunny top-up for tenant)",
    reference: "Optional reference", note: "Note", save: "Allocate credit", saving: "Saving…",
    history: "Wallet transactions", noEntries: "No transactions recorded.", choose: "Select a customer to view the wallet",
    after: "Balance after", noName: "—", ownerBadge: "Bunny video owner", usd: "USD",
    stateActive: "Active", stateLow: "Low balance", statePaused: "Service paused",
    threshold: "Alert threshold", shortfall: "Uncovered usage", lastSync: "Last usage sync",
    autoSync: "Auto-sync every", minutes: "min", stopNote: "When a tenant's allocation reaches zero, playback and uploads pause; the Bunny master balance is never debited.",
    syncSummary: "Synced: invoice delta {delta} · deducted {deducted}{shortfall}",
  },
} as const;

function money(value: string | number | null | undefined, locale: string) {
  if (value == null || value === "") return "—";
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value));
}

export default function BillingWalletsPage() {
  const locale = useLocale() === "en" ? "en" : "ar";
  const t = copy[locale];
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<PrepaidTenant | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [busy, setBusy] = useState(false);
  const [ledgerBusy, setLedgerBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const { data } = await platformApi.get<Snapshot>("/bunny-prepaid");
      setSnapshot(data);
      setSelected((current) => current ? (data.tenants.find((row) => row.tenant_id === current.tenant_id) ?? null) : null);
    } catch (error: any) { toast.error(error?.response?.data?.message || t.errorLoad); }
    finally { setBusy(false); }
  }, [t.errorLoad]);

  const loadLedger = useCallback(async (tenantId: number) => {
    setLedgerBusy(true);
    try {
      const { data } = await platformApi.get(`/billing-wallets/${tenantId}/transactions`, { params: { per_page: 50 } });
      setTransactions(data.data);
    } catch (error: any) { toast.error(error?.response?.data?.message || t.errorLedger); }
    finally { setLedgerBusy(false); }
  }, [t.errorLedger]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (selected) void loadLedger(selected.tenant_id); }, [selected, loadLedger]);

  async function submitAllocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || saving) return;
    setSaving(true);
    try {
      await platformApi.post(`/bunny-prepaid/allocate/${selected.tenant_id}`, {
        amount, reason: reason.trim(), reference: reference.trim() || undefined,
        note: note.trim() || undefined, idempotency_key: crypto.randomUUID(),
      });
      toast.success(t.successCredit);
      setAmount(""); setReason(""); setReference(""); setNote("");
      await load();
      await loadLedger(selected.tenant_id);
    } catch (error: any) { toast.error(error?.response?.data?.message || t.errorSave); }
    finally { setSaving(false); }
  }

  async function syncCharges() {
    setSyncing(true);
    try {
      const { data } = await platformApi.post("/bunny-prepaid/sync-charges");
      const message = data?.applied
        ? t.syncSummary
            .replace("{delta}", money(data?.delta_usd, locale))
            .replace("{deducted}", money(data?.deducted_usd, locale))
            .replace("{shortfall}", Number(data?.shortfall_usd || 0) > 0 ? ` · ${t.shortfall}: ${money(data.shortfall_usd, locale)}` : "")
        : (data?.reason || t.syncDone);
      toast.info(message);
      await load();
      if (selected) await loadLedger(selected.tenant_id);
    } catch (error: any) { toast.error(error?.response?.data?.message || t.errorSave); }
    finally { setSyncing(false); }
  }

  const rows = (snapshot?.tenants ?? []).filter((row) =>
    !query || `${row.name} ${row.slug}`.toLowerCase().includes(query.toLowerCase()));

  return <SuperAdminGuard><AppPage maxWidth="full"><div dir={locale === "ar" ? "rtl" : "ltr"}>
    <AppPageHeader title={t.title} description={t.description} actions={
      <div className="flex gap-2">
        <AppButton variant="outline" size="sm" onClick={() => void syncCharges()} disabled={syncing || busy}><CircleDollarSign className="h-4 w-4"/>{t.sync}</AppButton>
        <AppButton variant="outline" size="sm" onClick={() => void load()} disabled={busy}><RefreshCw className="h-4 w-4"/>{t.refresh}</AppButton>
      </div>}/>

    {snapshot && <>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <Stat label={t.bunnyBalance} value={money(snapshot.bunny_account.balance_usd, locale)} highlight/>
        <Stat label={t.monthCharges} value={money(snapshot.bunny_account.this_month_charges_usd, locale)}/>
        <Stat label={t.totalAllocated} value={money(snapshot.totals.allocated_usd, locale)}/>
        <Stat label={t.totalConsumed} value={money(snapshot.totals.consumed_usd, locale)}/>
        <Stat label={t.available} value={money(snapshot.totals.available_to_allocate_usd, locale)} highlight/>
        <Stat label={t.shortfall} value={money(snapshot.totals.shortfall_usd, locale)} danger={Number(snapshot.totals.shortfall_usd) > 0}/>
      </div>
      {snapshot.bunny_account.last_recharge && <p className="mb-2 text-xs text-muted-foreground">{t.lastTopup}: {money(snapshot.bunny_account.last_recharge.amount, locale)} · {snapshot.bunny_account.last_recharge.timestamp}</p>}
      <p className="mb-4 text-xs text-muted-foreground">{t.autoSync} {snapshot.settings.sync_interval_minutes} {t.minutes} · {t.threshold}: ${snapshot.settings.low_balance_threshold_usd} · {t.lastSync}: {snapshot.totals.last_charge_sync_at ? new Date(snapshot.totals.last_charge_sync_at).toLocaleString(locale === "ar" ? "ar-EG" : "en-US") : "—"} · {t.stopNote}</p>
    </>}

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(420px,0.9fr)]">
      <section className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex items-center gap-3 border-b border-border p-4"><div className="relative flex-1"><Search className={`absolute ${locale === "ar" ? "right-3" : "left-3"} top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground`}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t.search} className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"/></div><span className="text-xs text-muted-foreground">{rows.length}</span></div>
        {busy ? <div className="p-10 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin"/></div> : rows.length ? <div className="max-h-[70vh] overflow-auto">{rows.map((tenant) => <button key={tenant.tenant_id} onClick={() => setSelected(tenant)} className={`flex w-full items-center justify-between border-b border-border/70 p-4 text-start transition hover:bg-muted/40 ${selected?.tenant_id === tenant.tenant_id ? "bg-primary/5" : ""}`}>
          <span className="min-w-0"><span className="block truncate font-medium">{tenant.name} {tenant.is_bunny_owner && <span className="ms-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-700">{t.ownerBadge}</span>} {tenant.service_state !== "none" && <StateBadge state={tenant.service_state} copy={t}/>}</span><span className="block truncate text-xs text-muted-foreground">{tenant.slug} · {t.threshold}: ${tenant.low_balance_threshold_usd} · {t.lastSync}: {tenant.last_synced_at ? new Date(tenant.last_synced_at).toLocaleDateString(locale === "ar" ? "ar-EG" : "en-US") : "—"}</span></span>
          <span className="ms-3 whitespace-nowrap text-end"><span className="block font-semibold tabular-nums">{money(tenant.remaining_usd, locale)}</span><span className="text-[11px] text-muted-foreground">{t.allocated}: {money(tenant.allocated_usd, locale)} · {t.consumed}: {money(tenant.consumed_usd, locale)}</span>{Number(tenant.shortfall_usd) > 0 && <span className="block text-[11px] font-semibold text-destructive">{t.shortfall}: {money(tenant.shortfall_usd, locale)}</span>}</span>
        </button>)}</div> : <p className="p-8 text-center text-sm text-muted-foreground">{t.noEntries}</p>}
      </section>

      <section className="space-y-4">
        {selected ? <>
          <div className="rounded-2xl border border-border bg-card p-5"><div className="mb-3 flex items-center justify-between"><div><div className="flex items-center gap-2"><p className="text-sm text-muted-foreground">{t.remaining} · {selected.name}</p><StateBadge state={selected.service_state} copy={t}/></div><p className="text-2xl font-bold tabular-nums">{money(selected.remaining_usd, locale)}</p><p className="mt-1 text-xs text-muted-foreground">{t.allocated}: {money(selected.allocated_usd, locale)} · {t.consumed}: {money(selected.consumed_usd, locale)} · {t.monthCharges}: {money(selected.month_charges_usd, locale)}</p><p className="mt-0.5 text-xs text-muted-foreground">{t.threshold}: ${selected.low_balance_threshold_usd} · {t.lastSync}: {selected.last_synced_at ? new Date(selected.last_synced_at).toLocaleString(locale === "ar" ? "ar-EG" : "en-US") : "—"}{Number(selected.shortfall_usd) > 0 ? ` · ${t.shortfall}: ${money(selected.shortfall_usd, locale)}` : ""}</p></div><CircleDollarSign className="h-7 w-7 text-primary"/></div>
            <form onSubmit={submitAllocation} className="space-y-3 border-t border-border pt-4">
              <h2 className="font-semibold">{t.allocate}</h2>
              <p className="text-xs text-muted-foreground">{t.maxHint}: <strong className="text-emerald-600">{money(snapshot?.totals.available_to_allocate_usd, locale)}</strong></p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-sm"><span>{t.amount}</span><input required inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" className="h-10 w-full rounded-lg border border-input bg-background px-3"/></label>
                <label className="space-y-1 text-sm"><span>{t.reference}</span><input value={reference} onChange={(event) => setReference(event.target.value)} maxLength={100} className="h-10 w-full rounded-lg border border-input bg-background px-3"/></label>
              </div>
              <label className="block space-y-1 text-sm"><span>{t.reason} <span className="text-destructive">*</span></span><textarea required minLength={4} maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} rows={2} className="w-full rounded-lg border border-input bg-background p-3" placeholder={t.reasonRequired}/></label>
              <label className="block space-y-1 text-sm"><span>{t.note}</span><input value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} className="h-10 w-full rounded-lg border border-input bg-background px-3"/></label>
              <AppButton type="submit" disabled={saving || !amount || reason.trim().length < 4} className="w-full">{saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <Plus className="h-4 w-4"/>}{saving ? t.saving : t.save}</AppButton>
            </form>
          </div>
          <div className="overflow-hidden rounded-2xl border border-border bg-card"><div className="flex items-center gap-2 border-b border-border p-4"><History className="h-4 w-4"/><h2 className="font-semibold">{t.history}</h2></div>
            {ledgerBusy ? <div className="p-8 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin"/></div> : transactions.length ? <div className="max-h-[38vh] divide-y divide-border/70 overflow-auto">{transactions.map((item) => <div key={item.id} className="p-3 text-sm"><div className="flex justify-between gap-3"><span className="font-medium">{item.type}</span><span className={`font-semibold tabular-nums ${item.amount.startsWith("-") ? "text-destructive" : "text-emerald-600"}`}>{money(item.amount, locale)}</span></div><p className="mt-1 text-xs text-muted-foreground">{item.reason} · {item.created_by ?? t.noName} · {item.reference ?? t.noName}</p><p className="mt-1 text-xs text-muted-foreground">{t.after}: {money(item.balance_after, locale)}{item.created_at ? ` · ${new Date(item.created_at).toLocaleString(locale === "ar" ? "ar-EG" : "en-US")}` : ""}</p></div>)}</div> : <p className="p-8 text-center text-sm text-muted-foreground">{t.noEntries}</p>}
          </div>
        </> : <div className="flex min-h-72 items-center justify-center rounded-2xl border border-dashed border-border bg-card text-sm text-muted-foreground"><X className="me-2 h-4 w-4"/>{t.choose}</div>}
      </section>
    </div>
  </div></AppPage></SuperAdminGuard>;
}

function Stat({ label, value, highlight, danger }: { label: string; value: string; highlight?: boolean; danger?: boolean }) {
  return <div className={`rounded-2xl border p-4 ${danger ? "border-red-500/40 bg-red-500/5" : highlight ? "border-emerald-500/30 bg-emerald-500/5" : "border-border bg-card"}`}><p className="text-xs text-muted-foreground">{label}</p><p className={`mt-1 text-xl font-bold tabular-nums ${danger ? "text-red-600" : ""}`}>{value}</p></div>;
}

function StateBadge({ state, copy }: { state: PrepaidTenant["service_state"]; copy: { stateActive: string; stateLow: string; statePaused: string } }) {
  if (state === "paused") return <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold text-red-600">{copy.statePaused}</span>;
  if (state === "low") return <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-600">{copy.stateLow}</span>;
  if (state === "active") return <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">{copy.stateActive}</span>;
  return null;
}
