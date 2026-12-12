"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useLocale } from "next-intl";
import { CircleDollarSign, History, Loader2, Plus, RefreshCw, Search, X } from "lucide-react";
import SuperAdminGuard from "@/components/auth/SuperAdminGuard";
import { AppButton, AppPage, AppPageHeader } from "@/components/ui";
import platformApi from "@/services/api/platform-axios";
import { toast } from "sonner";

type Tenant = { id: number; name: string; slug: string; status: string; balance: string; currency: string };
type Transaction = { id: number; type: string; amount: string; balance_after: string; currency: string; reference: string | null; reason: string | null; created_by: string | null; created_at: string | null };
type PageMeta = { current_page: number; last_page: number; total: number };
const copy = {
  ar: { title: "أرصدة العملاء", description: "أرصدة المحفظة الداخلية وسجل التخصيصات اليدوية لكل عميل.", refresh: "تحديث", search: "ابحث باسم العميل أو النطاق", customer: "عميل", balance: "الرصيد", errorTenants: "تعذر تحميل أرصدة العملاء", errorLedger: "تعذر تحميل سجل المحفظة", successCredit: "تم إضافة الرصيد وتسجيل الحركة", successDebit: "تم خصم الرصيد وتسجيل الحركة", errorSave: "تعذر تسجيل التخصيص", allocate: "تخصيص يدوي", action: "الإجراء", credit: "إضافة رصيد", debit: "خصم رصيد", amount: "المبلغ", reason: "السبب", reasonRequired: "اكتب سبب التخصيص أو الخصم", reference: "مرجع اختياري", save: "تسجيل الحركة", saving: "جارٍ الحفظ…", history: "سجل الحركات", noEntries: "لا توجد حركات مسجلة.", choose: "اختر عميلًا لعرض محفظته", manual: "تخصيص يدوي", after: "الرصيد بعد الحركة", note: "ملاحظة اختيارية للمدفوعات النقدية", noName: "—" },
  en: { title: "Customer balances", description: "Internal wallet balances and manual allocation history for every tenant.", refresh: "Refresh", search: "Search by customer or domain", customer: "customers", balance: "Balance", errorTenants: "Could not load customer balances", errorLedger: "Could not load wallet history", successCredit: "Balance credited and recorded", successDebit: "Balance debited and recorded", errorSave: "Could not record the allocation", allocate: "Manual allocation", action: "Action", credit: "Credit balance", debit: "Debit balance", amount: "Amount", reason: "Reason", reasonRequired: "Explain the reason for this allocation", reference: "Optional reference", note: "Optional note for cash payments", save: "Record transaction", saving: "Saving…", history: "Transaction history", noEntries: "No transactions recorded.", choose: "Select a customer to view the wallet", manual: "Manual allocation", after: "Balance after", noName: "—" },
} as const;

export default function BillingWalletsPage() {
  const locale = useLocale() === "en" ? "en" : "ar";
  const t = copy[locale];
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [pagination, setPagination] = useState<PageMeta | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Tenant | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [walletBalance, setWalletBalance] = useState("0.00");
  const [walletCurrency, setWalletCurrency] = useState("EGP");
  const [busy, setBusy] = useState(false);
  const [ledgerBusy, setLedgerBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [direction, setDirection] = useState<"credit" | "debit">("credit");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const { data } = await platformApi.get("/billing-wallets", { params: { q: query || undefined, per_page: 100 } });
      setTenants(data.data);
      setPagination(data.pagination);
    } catch (error: any) { toast.error(error?.response?.data?.message || t.errorTenants); }
    finally { setBusy(false); }
  }, [query, t.errorTenants]);

  const loadLedger = useCallback(async (tenant: Tenant) => {
    setLedgerBusy(true);
    try {
      const { data } = await platformApi.get(`/billing-wallets/${tenant.id}/transactions`, { params: { per_page: 50 } });
      setTransactions(data.data);
      setWalletBalance(data.wallet.balance);
      setWalletCurrency(data.wallet.currency);
    } catch (error: any) { toast.error(error?.response?.data?.message || t.errorLedger); }
    finally { setLedgerBusy(false); }
  }, [t.errorLedger]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (selected) void loadLedger(selected); }, [selected, loadLedger]);

  async function submitAllocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || saving) return;
    setSaving(true);
    try {
      await platformApi.post(`/billing-wallets/${selected.id}/allocations`, {
        amount, direction, reason: reason.trim(), reference: reference.trim() || undefined,
        note: note.trim() || undefined, idempotency_key: crypto.randomUUID(),
      });
      toast.success(direction === "credit" ? t.successCredit : t.successDebit);
      setAmount(""); setReason(""); setReference(""); setNote("");
      await Promise.all([load(), loadLedger(selected)]);
    } catch (error: any) { toast.error(error?.response?.data?.message || t.errorSave); }
    finally { setSaving(false); }
  }

  return <SuperAdminGuard><AppPage maxWidth="full"><div dir={locale === "ar" ? "rtl" : "ltr"}>
    <AppPageHeader title={t.title} description={t.description} actions={<AppButton variant="outline" size="sm" onClick={() => void load()} disabled={busy}><RefreshCw className="h-4 w-4"/>{t.refresh}</AppButton>} />
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(420px,0.9fr)]">
      <section className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex items-center gap-3 border-b border-border p-4"><div className="relative flex-1"><Search className={`absolute ${locale === "ar" ? "right-3" : "left-3"} top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground`}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t.search} className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"/></div><span className="text-xs text-muted-foreground">{pagination?.total ?? 0} {t.customer}</span></div>
        {busy ? <div className="p-10 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin"/></div> : <div className="max-h-[70vh] overflow-auto">{tenants.map((tenant) => <button key={tenant.id} onClick={() => setSelected(tenant)} className={`flex w-full items-center justify-between border-b border-border/70 p-4 text-start transition hover:bg-muted/40 ${selected?.id === tenant.id ? "bg-primary/5" : ""}`}>
          <span className="min-w-0"><span className="block truncate font-medium">{tenant.name}</span><span className="block truncate text-xs text-muted-foreground">{tenant.slug} · {tenant.status}</span></span>
          <span className="ms-3 whitespace-nowrap text-end"><span className="block font-semibold tabular-nums">{tenant.balance} {tenant.currency}</span><span className="text-xs text-muted-foreground">{t.balance}</span></span>
        </button>)}</div>}
      </section>

      <section className="space-y-4">
        {selected ? <>
          <div className="rounded-2xl border border-border bg-card p-5"><div className="mb-3 flex items-center justify-between"><div><p className="text-sm text-muted-foreground">{t.balance} · {selected.name}</p><p className="text-2xl font-bold tabular-nums">{walletBalance} {walletCurrency}</p></div><CircleDollarSign className="h-7 w-7 text-primary"/></div>
            <form onSubmit={submitAllocation} className="space-y-3 border-t border-border pt-4">
              <h2 className="font-semibold">{t.allocate}</h2>
              <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-sm"><span>{t.action}</span><select value={direction} onChange={(event) => setDirection(event.target.value as "credit" | "debit")} className="h-10 w-full rounded-lg border border-input bg-background px-3"><option value="credit">{t.credit}</option><option value="debit">{t.debit}</option></select></label>
                <label className="space-y-1 text-sm"><span>{t.amount} ({walletCurrency})</span><input required inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" className="h-10 w-full rounded-lg border border-input bg-background px-3"/></label></div>
              <label className="block space-y-1 text-sm"><span>{t.reason} <span className="text-destructive">*</span></span><textarea required minLength={4} maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} rows={2} className="w-full rounded-lg border border-input bg-background p-3" placeholder={t.reasonRequired}/></label>
              <label className="block space-y-1 text-sm"><span>{t.reference}</span><input value={reference} onChange={(event) => setReference(event.target.value)} maxLength={100} className="h-10 w-full rounded-lg border border-input bg-background px-3"/></label>
              <label className="block space-y-1 text-sm"><span>{t.note}</span><input value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} className="h-10 w-full rounded-lg border border-input bg-background px-3"/></label>
              <AppButton type="submit" disabled={saving || !amount || reason.trim().length < 4} className="w-full">{saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <Plus className="h-4 w-4"/>}{saving ? t.saving : t.save}</AppButton>
            </form>
          </div>
          <div className="overflow-hidden rounded-2xl border border-border bg-card"><div className="flex items-center gap-2 border-b border-border p-4"><History className="h-4 w-4"/><h2 className="font-semibold">{t.history}</h2></div>
            {ledgerBusy ? <div className="p-8 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin"/></div> : transactions.length ? <div className="max-h-[38vh] divide-y divide-border/70 overflow-auto">{transactions.map((item) => <div key={item.id} className="p-3 text-sm"><div className="flex justify-between gap-3"><span className="font-medium">{item.type === "manual_allocation" ? t.manual : item.type}</span><span className={`font-semibold tabular-nums ${item.amount.startsWith("-") ? "text-destructive" : "text-emerald-600"}`}>{item.amount} {item.currency}</span></div><p className="mt-1 text-xs text-muted-foreground">{item.reason} · {item.created_by ?? t.noName} · {item.reference ?? t.noName}</p><p className="mt-1 text-xs text-muted-foreground">{t.after}: {item.balance_after} {item.currency}{item.created_at ? ` · ${new Date(item.created_at).toLocaleString(locale === "ar" ? "ar-EG" : "en-US")}` : ""}</p></div>)}</div> : <p className="p-8 text-center text-sm text-muted-foreground">{t.noEntries}</p>}
          </div>
        </> : <div className="flex min-h-72 items-center justify-center rounded-2xl border border-dashed border-border bg-card text-sm text-muted-foreground"><X className="me-2 h-4 w-4"/>{t.choose}</div>}
      </section>
    </div>
  </div></AppPage></SuperAdminGuard>;
}
