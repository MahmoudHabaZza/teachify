"use client";

import { useDeferredValue, useState, type ReactNode } from "react";
import { useLocale } from "next-intl";
import {
  AlertCircle,
  ArrowDownLeft,
  BookOpen,
  CheckCircle2,
  Clock3,
  CreditCard,
  RefreshCw,
  Search,
  Wallet,
  XCircle,
} from "lucide-react";
import { formatDateTime, formatNumber } from "@/lib/format";
import { cn } from "@/lib/cn";
import { usePaymentHistory } from "./hooks";
import type { PaymentHistoryFilters, PaymentHistoryItem, PaymentHistoryStatus } from "./types";

const INITIAL_FILTERS: PaymentHistoryFilters = {
  q: "",
  status: "all",
  type: "all",
  provider: "all",
  from: "",
  to: "",
  page: 1,
};

const STATUS_LABELS: Record<string, string> = {
  paid: "مدفوعة",
  pending: "قيد الانتظار",
  failed: "فشلت",
  expired: "منتهية",
};

const PROVIDER_LABELS: Record<string, string> = {
  fawaterk: "فواتيرك",
  paymob: "Paymob",
  paypal: "PayPal",
};

function formatAmount(amount: string, currency: string, locale: string): string {
  const currencyCode = currency?.toUpperCase() || "EGP";
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currencyCode,
      maximumFractionDigits: 2,
    }).format(Number(amount));
  } catch {
    return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(Number(amount))} ${currencyCode}`;
  }
}

function PaymentStatus({ status }: { status: PaymentHistoryStatus }) {
  const config = {
    paid: { Icon: CheckCircle2, tone: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
    pending: { Icon: Clock3, tone: "bg-amber-500/10 text-amber-700 dark:text-amber-300" },
    failed: { Icon: XCircle, tone: "bg-rose-500/10 text-rose-700 dark:text-rose-300" },
    expired: { Icon: AlertCircle, tone: "bg-muted text-muted-foreground" },
  }[status] ?? { Icon: AlertCircle, tone: "bg-muted text-muted-foreground" };
  const { Icon } = config;

  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold", config.tone)}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

function PaymentRow({ item, locale }: { item: PaymentHistoryItem; locale: string }) {
  const isCourse = item.payment_type === "course_purchase";
  const student = item.student_name || item.student_phone || "طالب";

  return (
    <tr className="border-b border-border/60 transition-colors hover:bg-muted/30 last:border-0">
      <td className="px-4 py-4 align-top">
        <div className="font-mono text-xs font-bold text-foreground" dir="ltr">{item.reference}</div>
        <div className="mt-1 text-xs text-muted-foreground">{formatDateTime(item.paid_at || item.created_at, locale)}</div>
      </td>
      <td className="px-4 py-4 align-top">
        <div className="font-bold text-foreground">{student}</div>
        {item.student_email && <div className="mt-1 max-w-52 truncate text-xs text-muted-foreground" dir="ltr">{item.student_email}</div>}
        {item.student_phone && <div className="mt-1 text-xs text-muted-foreground" dir="ltr">{item.student_phone}</div>}
      </td>
      <td className="px-4 py-4 align-top">
        <div className="flex items-center gap-2 font-semibold text-foreground">
          {isCourse ? <BookOpen className="h-4 w-4 text-primary" /> : <Wallet className="h-4 w-4 text-primary" />}
          {isCourse ? "شراء كورس" : "شحن محفظة"}
        </div>
        {item.course_title && <div className="mt-1 max-w-48 truncate text-xs text-muted-foreground">{item.course_title}</div>}
      </td>
      <td className="whitespace-nowrap px-4 py-4 align-top font-extrabold text-foreground" dir="ltr">
        {formatAmount(item.amount, item.currency, locale)}
      </td>
      <td className="px-4 py-4 align-top text-sm font-semibold">{PROVIDER_LABELS[item.provider] ?? item.provider}</td>
      <td className="px-4 py-4 align-top">
        <PaymentStatus status={item.status} />
        {item.failure_reason && item.status !== "paid" && (
          <div className="mt-1 max-w-48 text-xs text-rose-600" title={item.failure_reason}>{item.failure_reason}</div>
        )}
      </td>
    </tr>
  );
}

export function PaymentHistoryPage() {
  const locale = useLocale();
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const deferredQuery = useDeferredValue(filters.q);
  const query = usePaymentHistory({ ...filters, q: deferredQuery });
  const result = query.data;
  const setFilter = (key: Exclude<keyof PaymentHistoryFilters, "page">, value: string) => {
    setFilters((current) => ({ ...current, [key]: value, page: 1 }));
  };

  return (
    <main className="min-h-screen bg-background px-4 py-6 text-foreground sm:px-6 lg:px-8" dir="rtl">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
              <CreditCard className="h-3.5 w-3.5" /> المدفوعات والتحصيل
            </div>
            <h1 className="text-2xl font-black tracking-tight sm:text-3xl">سجل المدفوعات</h1>
            <p className="mt-2 text-sm text-muted-foreground">تابع عمليات شراء الكورسات وشحن المحافظ من جميع بوابات الدفع.</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
              <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-50" /><span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" /></span>
              تحديث تلقائي كل 10 ثوانٍ
            </span>
            <button
              type="button"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-bold transition hover:bg-muted disabled:opacity-60"
              aria-label="تحديث السجل"
            >
              <RefreshCw className={cn("h-4 w-4", query.isFetching && "animate-spin")} />
              <span className="hidden sm:inline">تحديث</span>
            </button>
          </div>
        </header>

        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="ملخص المدفوعات">
          <SummaryCard title="إجمالي العمليات" value={formatNumber(result?.summary.total ?? 0, locale)} icon={<CreditCard />} />
          <SummaryCard title="عمليات ناجحة" value={formatNumber(result?.summary.paid ?? 0, locale)} icon={<CheckCircle2 />} tone="success" />
          <SummaryCard title="قيد الانتظار" value={formatNumber(result?.summary.pending ?? 0, locale)} icon={<Clock3 />} tone="warning" />
          <SummaryCard title="إجمالي المحصل" value={result?.summary.paid_amounts.length
            ? result.summary.paid_amounts.map((row) => formatAmount(row.amount, row.currency, locale)).join(" · ")
            : formatAmount("0", "EGP", locale)} icon={<ArrowDownLeft />} tone="primary" />
        </section>

        <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
            <label className="relative sm:col-span-2 xl:col-span-2">
              <Search className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={filters.q}
                onChange={(event) => setFilter("q", event.target.value)}
                placeholder="ابحث بالطالب أو رقم العملية أو الكورس"
                className="h-11 w-full rounded-xl border border-border bg-background pe-10 ps-3 text-sm outline-none transition focus:border-primary/60 focus:ring-2 focus:ring-primary/10"
              />
            </label>
            <FilterSelect label="الحالة" value={filters.status} onChange={(value) => setFilter("status", value)} options={[["all", "كل الحالات"], ["paid", "مدفوعة"], ["pending", "قيد الانتظار"], ["failed", "فشلت"], ["expired", "منتهية"]]} />
            <FilterSelect label="نوع العملية" value={filters.type} onChange={(value) => setFilter("type", value)} options={[["all", "كل العمليات"], ["course_purchase", "شراء كورس"], ["wallet_topup", "شحن محفظة"]]} />
            <FilterSelect label="بوابة الدفع" value={filters.provider} onChange={(value) => setFilter("provider", value)} options={[["all", "كل البوابات"], ["fawaterk", "فواتيرك"], ["paymob", "Paymob"], ["paypal", "PayPal"]]} />
            <div className="flex gap-2">
              <input aria-label="من تاريخ" type="date" value={filters.from} onChange={(event) => setFilter("from", event.target.value)} className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-background px-2 text-xs outline-none focus:border-primary/60" />
              <input aria-label="إلى تاريخ" type="date" value={filters.to} onChange={(event) => setFilter("to", event.target.value)} className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-background px-2 text-xs outline-none focus:border-primary/60" />
            </div>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className="flex items-center justify-between border-b border-border px-4 py-4 sm:px-5">
            <div>
              <h2 className="font-extrabold">كل العمليات</h2>
              <p className="mt-1 text-xs text-muted-foreground">{formatNumber(result?.pagination.total ?? 0, locale)} عملية مطابقة</p>
            </div>
            {query.isFetching && <span className="text-xs text-muted-foreground">جارٍ التحديث…</span>}
          </div>
          {query.isError ? (
            <div className="flex min-h-56 flex-col items-center justify-center gap-3 px-4 text-center">
              <AlertCircle className="h-8 w-8 text-rose-500" />
              <p className="font-bold">تعذر تحميل سجل المدفوعات</p>
              <button type="button" onClick={() => void query.refetch()} className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">إعادة المحاولة</button>
            </div>
          ) : query.isLoading ? (
            <div className="space-y-3 p-5">{[0, 1, 2, 3].map((item) => <div key={item} className="h-14 animate-pulse rounded-xl bg-muted/60" />)}</div>
          ) : !result?.data.length ? (
            <div className="flex min-h-64 flex-col items-center justify-center px-4 text-center">
              <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground"><CreditCard className="h-7 w-7" /></span>
              <h3 className="font-extrabold">لا توجد عمليات دفع حتى الآن</h3>
              <p className="mt-2 max-w-md text-sm text-muted-foreground">ستظهر هنا عمليات شراء الكورسات وشحن المحافظ بعد تسجيلها من بوابة الدفع.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-start text-sm">
                <thead className="bg-muted/40 text-xs font-bold text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">العملية والتاريخ</th>
                    <th className="px-4 py-3">الطالب</th>
                    <th className="px-4 py-3">نوع الدفع</th>
                    <th className="px-4 py-3">المبلغ</th>
                    <th className="px-4 py-3">البوابة</th>
                    <th className="px-4 py-3">الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {result.data.map((item) => <PaymentRow key={item.id} item={item} locale={locale} />)}
                </tbody>
              </table>
            </div>
          )}
          {!!result?.data.length && (
            <div className="flex items-center justify-between border-t border-border px-4 py-3 text-sm sm:px-5">
              <span className="text-muted-foreground">صفحة {formatNumber(result.pagination.current_page, locale)} من {formatNumber(result.pagination.last_page, locale)}</span>
              <div className="flex gap-2">
                <button type="button" disabled={filters.page <= 1 || query.isFetching} onClick={() => setFilters((current) => ({ ...current, page: current.page - 1 }))} className="rounded-lg border border-border px-3 py-2 font-bold disabled:opacity-40">السابق</button>
                <button type="button" disabled={filters.page >= result.pagination.last_page || query.isFetching} onClick={() => setFilters((current) => ({ ...current, page: current.page + 1 }))} className="rounded-lg border border-border px-3 py-2 font-bold disabled:opacity-40">التالي</button>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function SummaryCard({ title, value, icon, tone = "neutral" }: { title: string; value: string; icon: ReactNode; tone?: "neutral" | "success" | "warning" | "primary" }) {
  const tones = {
    neutral: "bg-muted text-muted-foreground",
    success: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300",
    warning: "bg-amber-500/10 text-amber-600 dark:text-amber-300",
    primary: "bg-primary/10 text-primary",
  };
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-semibold text-muted-foreground">{title}</span>
        <span className={cn("flex h-10 w-10 items-center justify-center rounded-xl", tones[tone])}>{icon}</span>
      </div>
      <div className="mt-4 text-xl font-black tracking-tight sm:text-2xl">{value}</div>
    </div>
  );
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: [string, string][] }) {
  return (
    <label className="relative">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} className="h-11 w-full appearance-none rounded-xl border border-border bg-background px-3 text-sm outline-none transition focus:border-primary/60 focus:ring-2 focus:ring-primary/10">
        {options.map(([optionValue, optionLabel]) => <option key={optionValue} value={optionValue}>{optionLabel}</option>)}
      </select>
    </label>
  );
}
