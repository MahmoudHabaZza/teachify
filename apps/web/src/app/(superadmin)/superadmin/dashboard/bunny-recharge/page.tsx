"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  TicketCheck,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import SuperAdminGuard from "@/components/auth/SuperAdminGuard";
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
import platformApi from "@/services/api/platform-axios";

type PrepaidTenant = {
  tenant_id: number;
  name: string;
  slug: string;
  allocated_usd: string;
  consumed_usd: string;
  remaining_usd: string;
  month_charges_usd: string;
  service_state: string;
  bunny_paused: boolean;
};
type Snapshot = {
  bunny_account: {
    balance_usd: string;
    this_month_charges_usd: string;
    last_recharge: { amount: number; timestamp: string | null } | null;
  };
  totals: {
    allocated_usd: string;
    consumed_usd: string;
    remaining_usd: string;
    available_to_allocate_usd: string;
  };
  tenants: PrepaidTenant[];
  generated_at: string;
};
type VoucherBatch = {
  id: number;
  label: string;
  quantity: number;
  value_usd: string;
  total_usd: string;
  expires_at: string | null;
  revoked_at: string | null;
  restricted_tenant_id: number | null;
  restricted_tenant_name: string | null;
  redeemed_count: number;
  created_at: string | null;
};

const usd = (value: string | number | null | undefined) =>
  `$${Number(value ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const dateOf = (value: string | null | undefined) => {
  if (!value) return "—";
  try {
    return new Intl.DateTimeFormat("ar", { year: "numeric", month: "short", day: "numeric" }).format(new Date(value));
  } catch {
    return value;
  }
};

const messageOf = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message ||
  (err as Error)?.message ||
  fallback;

export default function SuperAdminBunnyRechargePage() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [batches, setBatches] = useState<VoucherBatch[]>([]);
  const [loading, setLoading] = useState(true);

  const [tenantId, setTenantId] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [allocating, setAllocating] = useState(false);

  const [label, setLabel] = useState("كود شحن Bunny");
  const [value, setValue] = useState("5.00");
  const [quantity, setQuantity] = useState("2");
  const [restrictedTenant, setRestrictedTenant] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [generating, setGenerating] = useState(false);
  const [generatedCodes, setGeneratedCodes] = useState<{ codes: string[]; value_usd: string; batch_id: number } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [snap, vouchers] = await Promise.all([
        platformApi.get<Snapshot>("/bunny-prepaid"),
        platformApi.get<{ batches: VoucherBatch[] }>("/bunny-prepaid/vouchers"),
      ]);
      setSnapshot(snap.data);
      setBatches(vouchers.data.batches ?? []);
      setTenantId((current) => current || (snap.data.tenants[0] ? String(snap.data.tenants[0].tenant_id) : ""));
    } catch (err) {
      toast.error(messageOf(err, "تعذّر تحميل بيانات Bunny."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const allocate = async (event: FormEvent) => {
    event.preventDefault();
    if (!tenantId || !amount) return;
    setAllocating(true);
    try {
      const idempotencyKey = `bunny-recharge-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      await platformApi.post(`/bunny-prepaid/allocate/${tenantId}`, {
        amount,
        note: note.trim() || null,
        idempotency_key: idempotencyKey,
      });
      toast.success(`تم شحن رصيد العميل بمبلغ ${usd(amount)} من رصيد Bunny المتاح.`);
      setAmount("");
      setNote("");
      await load();
    } catch (err) {
      toast.error(messageOf(err, "تعذّر شحن رصيد العميل."));
    } finally {
      setAllocating(false);
    }
  };

  const generate = async (event: FormEvent) => {
    event.preventDefault();
    setGenerating(true);
    setGeneratedCodes(null);
    try {
      const { data } = await platformApi.post<{ codes: string[]; value_usd: string; batch_id: number }>(
        "/bunny-prepaid/vouchers/generate",
        {
          label,
          quantity: Number(quantity),
          value,
          expires_at: expiresAt || null,
          tenant_id: restrictedTenant ? Number(restrictedTenant) : null,
        },
      );
      setGeneratedCodes(data);
      toast.success(`تم توليد ${data.codes.length} كود شحن بقيمة ${usd(data.value_usd)} لكل كود.`);
      await load();
    } catch (err) {
      toast.error(messageOf(err, "تعذّر توليد أكواد الشحن."));
    } finally {
      setGenerating(false);
    }
  };

  const revoke = async (batchId: number) => {
    try {
      await platformApi.post(`/billing-topups/vouchers/${batchId}/revoke`);
      toast.success("تم إلغاء الدفعة ومنع تفعيل أكوادها غير المستخدمة.");
      await load();
    } catch (err) {
      toast.error(messageOf(err, "تعذّر إلغاء الدفعة."));
    }
  };

  const downloadCsv = () => {
    if (!generatedCodes) return;
    const csv = ["Code,Value USD,Batch"].concat(
      generatedCodes.codes.map((code) => `${code},${generatedCodes.value_usd},${generatedCodes.batch_id}`),
    ).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `bunny-vouchers-${generatedCodes.batch_id}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const totals = snapshot?.totals;

  return (
    <SuperAdminGuard>
      <AppPage>
        <AppPageHeader
          title="شحن أرصدة Bunny للعملاء"
          description="أضف رصيد USD لعميل مباشرة من رصيد Bunny الفعلي، أو ولّد أكواد شحن يُفعّلها العميل بنفسه من لوحة تحكمه."
          actions={
            <AppButton variant="outline" onClick={() => void load()} disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              تحديث من Bunny
            </AppButton>
          }
        />

        {totals && (
          <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryCard label="رصيد Bunny الفعلي" value={usd(snapshot?.bunny_account.balance_usd)} />
            <SummaryCard label="المتاح للتخصيص" value={usd(totals.available_to_allocate_usd)} accent />
            <SummaryCard label="إجمالي المخصّص للعملاء" value={usd(totals.allocated_usd)} />
            <SummaryCard label="إجمالي المستهلك" value={usd(totals.consumed_usd)} />
          </div>
        )}

        <AppCard className="mb-6">
          <AppCardHeader>
            <AppCardTitle>طرق شحن رصيد العملاء</AppCardTitle>
            <AppCardDescription>
              لا يُسمح أبداً بتجاوز رصيد Bunny المتاح؛ يُسجّل كل شحن في دفتر التخصيصات ويُخصم الاستهلاك من رصيد العميل فقط.
            </AppCardDescription>
          </AppCardHeader>
          <AppCardContent>
            <AppTabs defaultValue="direct">
              <AppTabsList>
                <AppTabsTrigger value="direct">
                  <Wallet className="ml-2 h-4 w-4" />
                  شحن مباشر لعميل
                </AppTabsTrigger>
                <AppTabsTrigger value="vouchers">
                  <TicketCheck className="ml-2 h-4 w-4" />
                  أكواد الشحن
                </AppTabsTrigger>
              </AppTabsList>

              <AppTabsContent value="direct" className="mt-5">
                <form onSubmit={allocate} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">العميل</label>
                    <select
                      value={tenantId}
                      onChange={(e) => setTenantId(e.target.value)}
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                      required
                    >
                      <option value="">اختر العميل</option>
                      {(snapshot?.tenants ?? []).map((t) => (
                        <option key={t.tenant_id} value={t.tenant_id}>
                          {t.name} — {t.slug} ({usd(t.remaining_usd)})
                        </option>
                      ))}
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
                  <div className="lg:col-span-2">
                    <label className="mb-1.5 block text-sm font-medium">ملاحظة (اختياري)</label>
                    <AppInput value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثال: شحن شهري / دفعة بعد إيقاف الخدمة" />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-4">
                    <AppButton type="submit" disabled={allocating || !tenantId || !amount}>
                      {allocating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                      إضافة الرصيد للعميل
                    </AppButton>
                  </div>
                </form>
              </AppTabsContent>

              <AppTabsContent value="vouchers" className="mt-5">
                <form onSubmit={generate} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">اسم الدفعة</label>
                    <AppInput value={label} onChange={(e) => setLabel(e.target.value)} required />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">قيمة الكود (USD)</label>
                    <AppInput type="number" step="0.01" min="0.01" dir="ltr" value={value} onChange={(e) => setValue(e.target.value)} required />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">عدد الأكواد</label>
                    <AppInput type="number" min="1" max="500" dir="ltr" value={quantity} onChange={(e) => setQuantity(e.target.value)} required />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">مخصص لعميل معيّن (اختياري)</label>
                    <select
                      value={restrictedTenant}
                      onChange={(e) => setRestrictedTenant(e.target.value)}
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="">أي عميل</option>
                      {(snapshot?.tenants ?? []).map((t) => (
                        <option key={t.tenant_id} value={t.tenant_id}>{t.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">تاريخ الانتهاء (اختياري)</label>
                    <AppInput type="date" dir="ltr" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
                  </div>
                  <div className="flex items-end">
                    <AppButton type="submit" disabled={generating} className="w-full">
                      {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <TicketCheck className="h-4 w-4" />}
                      توليد أكواد الشحن
                    </AppButton>
                  </div>
                </form>

                {generatedCodes && (
                  <div className="mt-5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-emerald-800">
                        أكواد الدفعة #{generatedCodes.batch_id} — تُعرض مرة واحدة فقط (قيمة الكود {usd(generatedCodes.value_usd)})
                      </p>
                      <div className="flex gap-2">
                        <AppButton size="sm" variant="outline" onClick={() => {
                          void navigator.clipboard?.writeText(generatedCodes.codes.join("\n"));
                          toast.success("تم نسخ كل الأكواد");
                        }}>
                          <Copy className="h-3.5 w-3.5" />
                          نسخ الكل
                        </AppButton>
                        <AppButton size="sm" variant="outline" onClick={downloadCsv}>
                          <Download className="h-3.5 w-3.5" />
                          CSV
                        </AppButton>
                      </div>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {generatedCodes.codes.map((code) => (
                        <button
                          key={code}
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(code);
                            toast.success("تم نسخ الكود");
                          }}
                          className="flex items-center justify-between rounded-lg border bg-background px-3 py-2 font-mono text-xs hover:border-primary"
                          dir="ltr"
                        >
                          {code}
                          <Copy className="h-3.5 w-3.5 text-primary" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="mt-6">
                  <p className="mb-3 text-sm font-semibold">دفعات الأكواد السابقة</p>
                  <AppTable>
                    <AppTableHeader>
                      <AppTableRow>
                        <AppTableHead>الدفعة</AppTableHead>
                        <AppTableHead>القيمة</AppTableHead>
                        <AppTableHead>مُفعّل / الإجمالي</AppTableHead>
                        <AppTableHead>مخصص لـ</AppTableHead>
                        <AppTableHead>الحالة</AppTableHead>
                        <AppTableHead>إجراء</AppTableHead>
                      </AppTableRow>
                    </AppTableHeader>
                    <AppTableBody>
                      {batches.length ? batches.map((batch) => (
                        <AppTableRow key={batch.id}>
                          <AppTableCell>
                            <p className="font-medium">{batch.label}</p>
                            <p className="text-xs text-muted-foreground">{dateOf(batch.created_at)}</p>
                          </AppTableCell>
                          <AppTableCell dir="ltr">{usd(batch.value_usd)} × {batch.quantity}</AppTableCell>
                          <AppTableCell dir="ltr">{batch.redeemed_count} / {batch.quantity}</AppTableCell>
                          <AppTableCell>{batch.restricted_tenant_name ?? "أي عميل"}</AppTableCell>
                          <AppTableCell>
                            {batch.revoked_at ? (
                              <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold text-red-600">ملغاة</span>
                            ) : batch.expires_at && new Date(batch.expires_at) < new Date() ? (
                              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700">منتهية</span>
                            ) : (
                              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">نشطة</span>
                            )}
                          </AppTableCell>
                          <AppTableCell>
                            {!batch.revoked_at && (
                              <AppButton size="sm" variant="ghost" onClick={() => void revoke(batch.id)}>
                                <Ban className="h-3.5 w-3.5" />
                                إلغاء
                              </AppButton>
                            )}
                          </AppTableCell>
                        </AppTableRow>
                      )) : (
                        <AppTableRow>
                          <AppTableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                            لا توجد دفعات أكواد بعد.
                          </AppTableCell>
                        </AppTableRow>
                      )}
                    </AppTableBody>
                  </AppTable>
                </div>
              </AppTabsContent>
            </AppTabs>
          </AppCardContent>
        </AppCard>

        <AppCard>
          <AppCardHeader>
            <AppCardTitle>أرصدة العملاء المرتبطة بـ Bunny</AppCardTitle>
            <AppCardDescription>الرصيد المخصّص والمستهلك وحالة الخدمة لكل عميل، وزر شحن سريع.</AppCardDescription>
          </AppCardHeader>
          <AppCardContent className="p-0">
            <AppTable>
              <AppTableHeader>
                <AppTableRow>
                  <AppTableHead>العميل</AppTableHead>
                  <AppTableHead>المخصّص</AppTableHead>
                  <AppTableHead>المستهلك</AppTableHead>
                  <AppTableHead>المتبقي</AppTableHead>
                  <AppTableHead>الحالة</AppTableHead>
                  <AppTableHead>إجراء</AppTableHead>
                </AppTableRow>
              </AppTableHeader>
              <AppTableBody>
                {(snapshot?.tenants ?? []).length ? snapshot?.tenants.map((t) => (
                  <AppTableRow key={t.tenant_id}>
                    <AppTableCell>
                      <p className="font-medium">{t.name}</p>
                      <p className="text-xs text-muted-foreground" dir="ltr">{t.slug}</p>
                    </AppTableCell>
                    <AppTableCell dir="ltr">{usd(t.allocated_usd)}</AppTableCell>
                    <AppTableCell dir="ltr">{usd(t.consumed_usd)}</AppTableCell>
                    <AppTableCell dir="ltr" className="font-semibold">{usd(t.remaining_usd)}</AppTableCell>
                    <AppTableCell>
                      <StateBadge state={t.service_state} />
                    </AppTableCell>
                    <AppTableCell>
                      <AppButton
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setTenantId(String(t.tenant_id));
                          document.querySelector<HTMLElement>('input[placeholder="10.00"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
                          toast.info(`اخترت ${t.name} — أدخل المبلغ ثم اضغط إضافة الرصيد`);
                        }}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        شحن
                      </AppButton>
                    </AppTableCell>
                  </AppTableRow>
                )) : (
                  <AppTableRow>
                    <AppTableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                      لا يوجد عملاء مرتبطون بـ Bunny حالياً.
                    </AppTableCell>
                  </AppTableRow>
                )}
              </AppTableBody>
            </AppTable>
          </AppCardContent>
        </AppCard>
      </AppPage>
    </SuperAdminGuard>
  );
}

function SummaryCard({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <AppCard>
      <AppCardContent className="p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={`mt-1 text-xl font-bold ${accent ? "text-primary" : ""}`} dir="ltr">{value}</p>
      </AppCardContent>
    </AppCard>
  );
}

function StateBadge({ state }: { state: string }) {
  if (state === "exhausted") {
    return <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold text-red-600">متوقف (نفاد)</span>;
  }
  if (state === "low") {
    return <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700"><AlertTriangle className="h-3 w-3" />منخفض</span>;
  }
  if (state === "active") {
    return <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">نشط</span>;
  }
  return <span className="text-xs text-muted-foreground">—</span>;
}
