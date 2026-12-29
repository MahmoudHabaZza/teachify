"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock3,
  Copy,
  CreditCard,
  Database,
  Loader2,
  Radio,
  RefreshCw,
  Send,
  TicketCheck,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import api from "@/services/api/axios";
import {
  AppButton,
  AppCard,
  AppCardContent,
  AppCardDescription,
  AppCardHeader,
  AppCardTitle,
  AppInput,
  AppPage,
  AppPageHeader,
  AppTabs,
  AppTabsContent,
  AppTabsList,
  AppTabsTrigger,
  AppTable,
  AppTableBody,
  AppTableCell,
  AppTableHead,
  AppTableHeader,
  AppTableRow,
} from "@/components/ui";

type Transaction = {
  id: number;
  type: string;
  amount: string;
  balance_after: string;
  currency: string;
  reference: string | null;
  reason: string | null;
  created_at: string | null;
};

type TransferDetail = { method: string; details: Record<string, string> };

type Data = {
  wallet: {
    balance: string;
    currency: string;
    low_balance_threshold_usd: string;
    is_low: boolean;
    is_exhausted: boolean;
    service_paused: boolean;
    active_alert: { alert_type: string; message: string; created_at: string } | null;
  };
  prepaid: {
    allocated_usd: string;
    consumed_usd: string;
    remaining_usd: string;
    available_to_allocate_usd: string;
    bunny_month_charges_usd: string;
    last_sync_at: string | null;
    live_available: boolean;
  };
  bunny_account: {
    balance_usd: string;
    this_month_charges_usd: string;
    traffic_charges_usd: string;
    storage_charges_usd: string;
    tax_charges_usd: string;
    billable_bandwidth_bytes: number;
  } | null;
  bunny_error: string | null;
  transactions: Transaction[];
  methods: { voucher: boolean; manual: boolean };
  transfer_details: TransferDetail[];
  generated_at: string;
};

const usd = (value: string | number | null | undefined) =>
  `$${Number(value ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const dateOf = (value: string | null | undefined) => {
  if (!value) return "—";
  try {
    return new Intl.DateTimeFormat("ar", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  } catch {
    return value;
  }
};

const bytesOf = (bytes: number | undefined) => {
  if (!bytes) return "0 GB";
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${bytes} B`;
};

const typeLabel: Record<string, string> = {
  credit: "شحن رصيد",
  debit: "خصم استهلاك",
  voucher: "كود شحن",
  manual: "تحويل يدوي",
  refund: "استرداد",
  adjustment: "تسوية",
};

const methodLabel: Record<string, string> = {
  instapay: "إنستاباي",
  mobile_wallet: "محفظة إلكترونية",
  bank_transfer: "تحويل بنكي",
};

export default function TenantBunnyWalletPage() {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [redeeming, setRedeeming] = useState(false);
  const [method, setMethod] = useState("instapay");
  const [amount, setAmount] = useState("");
  const [txNumber, setTxNumber] = useState("");
  const [transferredAt, setTransferredAt] = useState(new Date().toISOString().slice(0, 10));
  const [receipt, setReceipt] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: json } = await api.get<Data>("/teacher/billing/bunny");
      setData(json);
    } catch (err) {
      const message = (err as { response?: { data?: { message?: string } }; message?: string })
        ?.response?.data?.message || (err as Error)?.message || "تعذّر تحميل بيانات الرصيد.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const redeem = async (event: FormEvent) => {
    event.preventDefault();
    if (!code.trim()) return;
    setRedeeming(true);
    try {
      const { data: json } = await api.post<{ message: string; amount_usd: string; balance: string }>(
        "/teacher/billing/bunny/redeem",
        { code: code.trim() },
      );
      toast.success(`تم شحن ${usd(json.amount_usd)} بنجاح. رصيدك الآن ${usd(json.balance)}`);
      setCode("");
      await load();
    } catch (err) {
      const message = (err as { response?: { data?: { message?: string } }; message?: string })
        ?.response?.data?.message || "تعذّر تفعيل كود الشحن.";
      toast.error(message);
    } finally {
      setRedeeming(false);
    }
  };

  const submitManual = async (event: FormEvent) => {
    event.preventDefault();
    if (!receipt) {
      toast.error("يرجى إرفاق صورة أو ملف الإيصال.");
      return;
    }
    setSubmitting(true);
    try {
      const body = new FormData();
      body.append("method", method);
      body.append("claimed_amount", amount);
      body.append("currency", "USD");
      body.append("transaction_number", txNumber);
      body.append("transferred_at", transferredAt);
      body.append("receipt", receipt);
      await api.post("/teacher/billing/bunny/manual-topup", body, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      toast.success("تم إرسال طلب الشحن للمراجعة وسيُضاف الرصيد بعد التأكيد.");
      setAmount("");
      setTxNumber("");
      setReceipt(null);
      await load();
    } catch (err) {
      const message = (err as { response?: { data?: { message?: string } }; message?: string })
        ?.response?.data?.message || "تعذّر إرسال طلب الشحن.";
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  const wallet = data?.wallet;
  const prepaid = data?.prepaid;
  const status = wallet?.service_paused ? "paused" : wallet?.is_low ? "low" : "active";

  return (
    <AppPage>
      <AppPageHeader
        title="استهلاك فيديوهات Bunny والرصيد"
        description="رصيدك بالدولار لاستضافة وبث فيديوهات Bunny، مع سجل الاستهلاك وطرق الشحن الفورية."
        actions={
          <AppButton variant="outline" onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            تحديث
          </AppButton>
        }
      />

      {error && (
        <div className="mb-5 flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
          <AppButton size="sm" variant="ghost" className="mr-auto" onClick={() => void load()}>
            إعادة المحاولة
          </AppButton>
        </div>
      )}

      {wallet?.service_paused && (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-4 text-sm text-red-800">
          <Ban className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">تم إيقاف خدمة الفيديو مؤقتاً لنفاد الرصيد</p>
            <p className="mt-1 opacity-90">
              لا يُسحب أي استهلاك من الرصيد الرئيسي لـ Bunny. اشحن رصيدك بأحد الطرق أدناه لتُستأنف خدمة البث والرفع تلقائياً فور إضافة الرصيد.
            </p>
          </div>
        </div>
      )}

      {!wallet?.service_paused && wallet?.is_low && (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">رصيدك منخفض</p>
            <p className="mt-1 opacity-90">
              رصيدك الحالي {usd(wallet.balance)} أقل من حد التنبيه {usd(wallet.low_balance_threshold_usd)}. اشحن الآن لتجنب إيقاف خدمة الفيديو عند النفاد.
            </p>
          </div>
        </div>
      )}

      {wallet && prepaid && (
        <div className="mb-6 grid gap-4 lg:grid-cols-3">
          <AppCard className="lg:col-span-2 border-primary/20 bg-gradient-to-l from-primary/5 to-transparent">
            <AppCardContent className="p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm text-muted-foreground">الرصيد المتاح لاستهلاك الفيديوهات</p>
                  <p className="mt-2 text-4xl font-bold tracking-tight text-primary" dir="ltr">
                    {usd(wallet.balance)}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    آخر مزامنة: {dateOf(prepaid.last_sync_at)}
                  </p>
                </div>
                <StatusBadge status={status} />
              </div>
              <div className="mt-5">
                <div className="mb-1.5 flex justify-between text-xs text-muted-foreground">
                  <span>حد التنبيه: {usd(wallet.low_balance_threshold_usd)}</span>
                  <span>الرصيد المخصّص: {usd(prepaid.allocated_usd)}</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full transition-all ${
                      status === "paused" ? "bg-red-500" : status === "low" ? "bg-amber-500" : "bg-emerald-500"
                    }`}
                    style={{
                      width: `${Math.min(100, Math.max(0, Number(prepaid.allocated_usd) > 0
                        ? (Number(wallet.balance) / Number(prepaid.allocated_usd)) * 100
                        : 0))}%`,
                    }}
                  />
                </div>
              </div>
            </AppCardContent>
          </AppCard>

          <AppCard>
            <AppCardContent className="space-y-3 p-6">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Radio className="h-4 w-4 text-primary" />
                حالة حساب Bunny المباشر
              </div>
              {prepaid.live_available && data.bunny_account ? (
                <>
                  <StatRow label="رصيد Bunny الفعلي" value={usd(data.bunny_account.balance_usd)} />
                  <StatRow label="فاتورة الشهر الحالي" value={usd(data.bunny_account.this_month_charges_usd)} />
                  <StatRow label="البيانات المستهلكة" value={bytesOf(data.bunny_account.billable_bandwidth_bytes)} />
                  <StatRow label="متاح للتخصيص للعملاء" value={usd(prepaid.available_to_allocate_usd)} accent />
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {data.bunny_error ?? "بيانات Bunny غير متاحة حالياً."}
                </p>
              )}
            </AppCardContent>
          </AppCard>
        </div>
      )}

      {prepaid && (
        <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard icon={<Wallet className="h-4 w-4" />} label="إجمالي الرصيد المخصّص" value={usd(prepaid.allocated_usd)} />
          <MetricCard icon={<Database className="h-4 w-4" />} label="الاستهلاك المخصوم" value={usd(prepaid.consumed_usd)} />
          <MetricCard icon={<CreditCard className="h-4 w-4" />} label="الرصيد المتبقي" value={usd(prepaid.remaining_usd)} />
          <MetricCard icon={<Clock3 className="h-4 w-4" />} label="رسوم Bunny هذا الشهر" value={usd(prepaid.bunny_month_charges_usd)} />
        </div>
      )}

      <AppCard className="mb-6">
        <AppCardHeader>
          <AppCardTitle>شحن الرصيد</AppCardTitle>
          <AppCardDescription>
            اختر الطريقة المناسبة؛ كل شحن يُضاف مباشرة إلى رصيد فيديوهات Bunny الخاص بك دون المساس بحساب المنصة الرئيسي.
          </AppCardDescription>
        </AppCardHeader>
        <AppCardContent>
          <AppTabs defaultValue="voucher">
            <AppTabsList>
              <AppTabsTrigger value="voucher">
                <TicketCheck className="ml-2 h-4 w-4" />
                كود شحن
              </AppTabsTrigger>
              <AppTabsTrigger value="manual">
                <Send className="ml-2 h-4 w-4" />
                تحويل وإيصال
              </AppTabsTrigger>
            </AppTabsList>

            <AppTabsContent value="voucher" className="mt-5">
              <form onSubmit={redeem} className="flex max-w-2xl flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label className="mb-1.5 block text-sm font-medium">كود الشحن</label>
                  <AppInput
                    dir="ltr"
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="VCH..."
                    disabled={redeeming || data?.methods.voucher === false}
                  />
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    أدخل الكود الذي زوّدك به مدير المنصة؛ يُفعّل مرة واحدة فقط ويُضاف فوراً إلى رصيدك.
                  </p>
                </div>
                <AppButton type="submit" disabled={redeeming || !code.trim() || data?.methods.voucher === false}>
                  {redeeming ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  تفعيل الكود
                </AppButton>
              </form>
            </AppTabsContent>

            <AppTabsContent value="manual" className="mt-5">
              {data?.transfer_details && data.transfer_details.length > 0 && (
                <div className="mb-5 grid gap-3 sm:grid-cols-2">
                  {data.transfer_details.map((row) => (
                    <div key={row.method} className="rounded-xl border bg-muted/30 p-4 text-sm">
                      <p className="mb-2 font-semibold">{methodLabel[row.method] ?? row.method}</p>
                      {Object.entries(row.details ?? {}).map(([key, value]) => (
                        <div key={key} className="flex items-center justify-between gap-2 py-0.5 text-xs">
                          <span className="text-muted-foreground">{key}</span>
                          <span className="flex items-center gap-1 font-mono" dir="ltr">
                            {value}
                            <button
                              type="button"
                              title="نسخ"
                              onClick={() => {
                                void navigator.clipboard?.writeText(String(value));
                                toast.success("تم النسخ");
                              }}
                            >
                              <Copy className="h-3 w-3 text-primary" />
                            </button>
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
              <form onSubmit={submitManual} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-sm font-medium">طريقة التحويل</label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="instapay">إنستاباي</option>
                    <option value="mobile_wallet">محفظة إلكترونية</option>
                    <option value="bank_transfer">تحويل بنكي</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium">المبلغ (USD)</label>
                  <AppInput
                    type="number"
                    step="0.01"
                    min="0.01"
                    dir="ltr"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="10.00"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium">رقم العملية</label>
                  <AppInput dir="ltr" value={txNumber} onChange={(e) => setTxNumber(e.target.value)} required />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium">تاريخ التحويل</label>
                  <AppInput type="date" dir="ltr" value={transferredAt} onChange={(e) => setTransferredAt(e.target.value)} required />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-sm font-medium">إيصال التحويل (صورة أو PDF)</label>
                  <AppInput
                    type="file"
                    accept="image/png,image/jpeg,image/webp,application/pdf"
                    onChange={(e) => setReceipt(e.target.files?.[0] ?? null)}
                    required
                  />
                </div>
                <div className="flex items-end">
                  <AppButton type="submit" disabled={submitting || data?.methods.manual === false} className="w-full">
                    {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    إرسال طلب الشحن
                  </AppButton>
                </div>
              </form>
            </AppTabsContent>
          </AppTabs>
        </AppCardContent>
      </AppCard>

      <AppCard>
        <AppCardHeader>
          <AppCardTitle>سجل حركات الرصيد</AppCardTitle>
          <AppCardDescription>آخر 50 عملية شحن وخصم على محفظة Bunny بالدولار.</AppCardDescription>
        </AppCardHeader>
        <AppCardContent className="p-0">
          <AppTable>
            <AppTableHeader>
              <AppTableRow>
                <AppTableHead>التاريخ</AppTableHead>
                <AppTableHead>النوع</AppTableHead>
                <AppTableHead>المبلغ</AppTableHead>
                <AppTableHead>الرصيد بعد الحركة</AppTableHead>
                <AppTableHead>المرجع / البيان</AppTableHead>
              </AppTableRow>
            </AppTableHeader>
            <AppTableBody>
              {data?.transactions.length ? (
                data.transactions.map((tx) => (
                  <AppTableRow key={tx.id}>
                    <AppTableCell>{dateOf(tx.created_at)}</AppTableCell>
                    <AppTableCell>{typeLabel[tx.type] ?? tx.type}</AppTableCell>
                    <AppTableCell className={Number(tx.amount) >= 0 ? "font-semibold text-emerald-600" : "font-semibold text-red-600"} dir="ltr">
                      {Number(tx.amount) >= 0 ? "+" : ""}{usd(tx.amount)}
                    </AppTableCell>
                    <AppTableCell dir="ltr">{usd(tx.balance_after)}</AppTableCell>
                    <AppTableCell className="text-xs text-muted-foreground">
                      {tx.reason || tx.reference || "—"}
                    </AppTableCell>
                  </AppTableRow>
                ))
              ) : (
                <AppTableRow>
                  <AppTableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                    لا توجد حركات بعد.
                  </AppTableCell>
                </AppTableRow>
              )}
            </AppTableBody>
          </AppTable>
        </AppCardContent>
      </AppCard>

      <p className="mt-5 text-center text-xs text-muted-foreground">
        للاستفادة من تفاصيل استهلاك كل فيديو،{" "}
        <Link href="/teacher/billing" className="text-primary underline">
          افتح صفحة تحليلات الاستهلاك
        </Link>
        .
      </p>
    </AppPage>
  );
}

function StatusBadge({ status }: { status: "active" | "low" | "paused" }) {
  if (status === "paused") {
    return <span className="rounded-full bg-red-500/15 px-3 py-1 text-xs font-semibold text-red-600">الخدمة متوقفة</span>;
  }
  if (status === "low") {
    return <span className="rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-700">رصيد منخفض</span>;
  }
  return <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-700">الخدمة نشطة</span>;
}

function StatRow({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className={`font-semibold ${accent ? "text-primary" : ""}`} dir="ltr">{value}</span>
    </div>
  );
}

function MetricCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <AppCard>
      <AppCardContent className="flex items-center gap-3 p-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">{icon}</div>
        <div className="min-w-0">
          <p className="truncate text-xs text-muted-foreground">{label}</p>
          <p className="text-lg font-semibold" dir="ltr">{value}</p>
        </div>
      </AppCardContent>
    </AppCard>
  );
}
