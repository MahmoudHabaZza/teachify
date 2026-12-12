"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { publicCourseService } from "./services";
import { PUBLIC_COURSE_QUERY_KEY } from "./constants";
import { resolveStudentAccessToken } from "@/services/api/tenant-student-fetch";
import { CATALOG_ENROLLED_KEY } from "@/features/course-catalog/constants";

/**
 * Enrollment is per-identity. Tag the key with the resolved credential so the
 * teacher's enrollment never leaks into the student's view (and vice versa)
 * when both sessions coexist in the same browser.
 */
function enrollmentSessionTag(): string {
  const token = resolveStudentAccessToken();
  if (!token) return "anon";
  const id = token.split("|")[0];
  return id ? `user:${id}` : "anon";
}

/** Shared query-key builders so payment success can refresh the exact caches. */
export function enrollmentQueryKey(slug: string) {
  return [PUBLIC_COURSE_QUERY_KEY, "enrollment", slug, enrollmentSessionTag()] as const;
}

export function courseDetailQueryKey(slug: string) {
  return [PUBLIC_COURSE_QUERY_KEY, "detail", slug] as const;
}

export function usePublicCourse(slug: string | null) {
  return useQuery({
    queryKey: courseDetailQueryKey(slug ?? ""),
    queryFn: () => publicCourseService.getBySlug(slug!),
    enabled: !!slug,
    staleTime: 5 * 60 * 1000,
  });
}

export function usePublicCourseModules(slug: string | null) {
  return useQuery({
    queryKey: [PUBLIC_COURSE_QUERY_KEY, "modules", slug],
    queryFn: () => publicCourseService.getModules(slug!),
    enabled: !!slug,
    staleTime: 5 * 60 * 1000,
  });
}

export function useRelatedCourses(slug: string | null) {
  return useQuery({
    queryKey: [PUBLIC_COURSE_QUERY_KEY, "related", slug],
    queryFn: () => publicCourseService.getRelated(slug!),
    enabled: !!slug,
    staleTime: 10 * 60 * 1000,
  });
}

export function useEnrollmentCheck(slug: string | null, enabled = true) {
  return useQuery({
    queryKey: enrollmentQueryKey(slug ?? ""),
    queryFn: () => publicCourseService.checkEnrollment(slug!),
    enabled: !!slug && enabled,
    staleTime: 2 * 60 * 1000,
  });
}

export function useLessonVideo(slug: string | null, lessonId: string | null) {
  return useQuery({
    queryKey: [PUBLIC_COURSE_QUERY_KEY, "video", slug, lessonId],
    queryFn: () => publicCourseService.getLessonVideo(slug!, lessonId!),
    enabled: !!slug && !!lessonId,
    staleTime: 60 * 1000,
  });
}

export function useLessonFiles(slug: string | null, lessonId: string | null) {
  return useQuery({
    queryKey: [PUBLIC_COURSE_QUERY_KEY, "files", slug, lessonId],
    queryFn: () => publicCourseService.getLessonFiles(slug!, lessonId!),
    enabled: !!slug && !!lessonId,
    staleTime: 60 * 1000,
  });
}

export function usePurchaseCourse(slug: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => publicCourseService.purchaseCourse(slug!),
    onSuccess: (data) => {
      if (data.enrolled && slug) {
        queryClient.setQueryData(enrollmentQueryKey(slug), {
          enrolled: true,
          enrollment: data.enrollment ?? null,
        });
        queryClient.invalidateQueries({ queryKey: courseDetailQueryKey(slug) });
        queryClient.invalidateQueries({ queryKey: [CATALOG_ENROLLED_KEY, "enrolled"] });
      }

      queryClient.invalidateQueries({ queryKey: ["wallet"] });
    },
  });
}

export function useCreateDirectCoursePayment(slug: string | null) {
  return useMutation({
    mutationFn: ({ provider, paypalCurrency }: { provider: string; paypalCurrency?: string }) =>
      publicCourseService.createDirectPayment(slug!, provider, paypalCurrency),
    onSuccess: ({ paymentUrl }) => {
      window.location.assign(paymentUrl);
    },
  });
}

export function useDirectCoursePaymentQuote(
  slug: string | null,
  provider: string | null,
  enabled = true,
  paypalCurrency?: string,
) {
  return useQuery({
    queryKey: [PUBLIC_COURSE_QUERY_KEY, "direct-payment-quote", slug, provider, paypalCurrency],
    queryFn: () => publicCourseService.getDirectCoursePaymentQuote(slug!, provider ?? undefined, paypalCurrency),
    enabled: !!slug && !!provider && enabled,
    staleTime: 60_000,
  });
}
