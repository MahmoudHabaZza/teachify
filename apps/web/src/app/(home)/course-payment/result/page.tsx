"use client";

import { Suspense, useEffect } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { publicCourseService } from "@/features/public-course/services";
import {
  courseDetailQueryKey,
  enrollmentQueryKey,
} from "@/features/public-course/hooks";
import { useActiveTenant } from "@/hooks/useActiveTenant";
import { resolveStudentAccessToken } from "@/services/api/tenant-student-fetch";
import { CATALOG_ENROLLED_KEY } from "@/features/course-catalog/constants";

function paymentSessionTag(): string {
  const token = resolveStudentAccessToken();
  if (!token) return "anon";
  const id = token.split("|")[0];
  return id ? `user:${id}` : "anon";
}

function CoursePaymentResult() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const { tenant } = useActiveTenant();
  const reference = searchParams.get("reference");
  const result = useQuery({
    // Payment status is tenant/user specific; scope the key so a context
    // switch never shows another session's result.
    queryKey: [
      "direct-course-payment",
      tenant?.id ?? "no-tenant",
      paymentSessionTag(),
      reference,
    ],
    queryFn: () => publicCourseService.getDirectPaymentStatus(reference!),
    enabled: Boolean(reference),
    // Stop polling once the gateway reached a terminal state.
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "paid" || status === "failed" || status === "expired"
        ? false
        : 3000;
    },
    retry: 2,
  });

  const payment = result.data;
  const isPaid = payment?.status === "paid";
  const isFailed = payment?.status === "failed" || payment?.status === "expired";

  // A paid webhook completes enrollment server-side. Refresh the cached
  // enrollment/course detail so "ابدأ التعلم" reflects the new state even if
  // the student checked enrollment just before paying (2-minute staleTime).
  useEffect(() => {
    if (isPaid && payment?.courseSlug) {
      const courseSlug = payment.courseSlug;
      qc.setQueryData(enrollmentQueryKey(courseSlug), {
        enrolled: true,
        enrollment: null,
      });
      qc.invalidateQueries({ queryKey: courseDetailQueryKey(courseSlug) });
      qc.invalidateQueries({ queryKey: [CATALOG_ENROLLED_KEY, "enrolled"] });
      qc.invalidateQueries({ queryKey: ["wallet"] });
      const redirectTimer = window.setTimeout(() => {
        router.replace(`/courses/${encodeURIComponent(courseSlug)}`);
      }, 1500);
      return () => window.clearTimeout(redirectTimer);
    }
  }, [isPaid, payment?.courseSlug, qc, router]);

  return (
    <main className="mx-auto flex min-h-[65vh] max-w-xl items-center justify-center px-4 py-12">
      <section className="w-full rounded-3xl border border-border/60 bg-card p-8 text-center shadow-xl">
        {!reference ? (
          <>
            <AlertCircle className="mx-auto h-12 w-12 text-amber-500" />
            <h1 className="mt-4 text-xl font-bold">تعذر التحقق من عملية الدفع</h1>
            <p className="mt-2 text-sm text-muted-foreground">رابط النتيجة لا يحتوي على رقم العملية.</p>
            <Link href="/courses" className="mt-6 inline-flex rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground">
              تصفح الدورات
            </Link>
          </>
        ) : result.isError ? (
          <>
            <AlertCircle className="mx-auto h-12 w-12 text-amber-500" />
            <h1 className="mt-4 text-xl font-bold">تعذر التحقق من الدفع</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {result.error instanceof Error ? result.error.message : "حاول تحديث الصفحة بعد قليل."}
            </p>
            <button type="button" onClick={() => void result.refetch()} className="mt-6 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground">
              إعادة المحاولة
            </button>
          </>
        ) : result.isPending ? (
          <>
            <Loader2 className="mx-auto h-12 w-12 animate-spin text-primary" />
            <h1 className="mt-4 text-xl font-bold">جارٍ تأكيد الدفع</h1>
            <p className="mt-2 text-sm text-muted-foreground">قد يستغرق تأكيد العملية لحظات، لا تغلق الصفحة.</p>
          </>
        ) : isPaid ? (
          <>
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
            <h1 className="mt-4 text-xl font-bold">تم الدفع والاشتراك بنجاح</h1>
            <p className="mt-2 text-sm text-muted-foreground">أصبح محتوى الدورة متاحاً في حسابك.</p>
            {payment.courseSlug && (
              <Link href={`/courses/${encodeURIComponent(payment.courseSlug)}`} className="mt-6 inline-flex rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground">
                ابدأ التعلم
              </Link>
            )}
          </>
        ) : isFailed ? (
          <>
            <AlertCircle className="mx-auto h-12 w-12 text-red-500" />
            <h1 className="mt-4 text-xl font-bold">لم تكتمل عملية الدفع</h1>
            <p className="mt-2 text-sm text-muted-foreground">{payment?.failureReason ?? "يمكنك العودة للدورة والمحاولة مرة أخرى."}</p>
            {payment?.courseSlug && (
              <Link href={`/courses/${encodeURIComponent(payment.courseSlug)}`} className="mt-6 inline-flex rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground">
                العودة إلى الدورة
              </Link>
            )}
          </>
        ) : (
          <>
            <Loader2 className="mx-auto h-12 w-12 animate-spin text-primary" />
            <h1 className="mt-4 text-xl font-bold">بانتظار تأكيد بوابة الدفع</h1>
            <p className="mt-2 text-sm text-muted-foreground">سيتم تحديث حالة العملية تلقائياً.</p>
          </>
        )}
      </section>
    </main>
  );
}

export default function CoursePaymentResultPage() {
  return (
    <Suspense fallback={<main className="min-h-[65vh]" />}>
      <CoursePaymentResult />
    </Suspense>
  );
}
