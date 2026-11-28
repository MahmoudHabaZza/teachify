import { api } from "@/services/api";
import { tenantStudentFetch } from "@/services/api/tenant-student-fetch";
import type { PublicCourse, PublicCourseModule, PublicCourseSection, PublicCourseLesson, PublicCourseLessonVideo, PublicCourseLessonFiles, EnrollmentCheck, RelatedCourse } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Raw API responses have untyped shapes
type Raw = Record<string, any>;

function formatCourse(raw: Raw): PublicCourse {
  return {
    id: String(raw.id),
    tenantId: String(raw.tenantId ?? ""),
    title: raw.title,
    slug: raw.slug,
    subtitle: raw.subtitle ?? null,
    shortDescription: raw.shortDescription ?? null,
    description: raw.description ?? null,
    fullDescription: raw.fullDescription ?? null,
    thumbnail: raw.thumbnail ?? null,
    coverImage: raw.coverImage ?? null,
    status: raw.status ?? "draft",
    deliveryMode: raw.deliveryMode ?? "recorded_only",
    visibility: raw.visibility ?? "private",
    difficulty: raw.difficulty ?? "beginner",
    language: raw.language ?? "ar",
    duration: raw.duration ?? null,
    pricingType: raw.pricingType ?? "free",
    price: raw.price ?? null,
    currency: raw.currency ?? null,
    discountPrice: raw.discountPrice ?? null,
    enrollmentLimit: raw.enrollmentLimit ?? null,
    startDate: raw.startDate ?? null,
    endDate: raw.endDate ?? null,
    certificateEnabled: raw.certificateEnabled ?? false,
    featured: raw.featured ?? false,
    seo: {
      title: raw.seo?.title ?? null,
      description: raw.seo?.description ?? null,
      keywords: raw.seo?.keywords ?? null,
    },
    tags: (raw.tags ?? []).map((t: Raw) => ({
      id: String(t.id),
      name: t.name,
      slug: t.slug,
    })),
    requirements: raw.requirements ?? [],
    learningOutcomes: raw.learningOutcomes ?? [],
    targetAudience: raw.targetAudience ?? [],
    instructor: raw.instructor
      ? {
          id: String(raw.instructor.id),
          name: raw.instructor.name,
          avatar: raw.instructor.avatar ?? null,
          bio: raw.instructor.bio ?? raw.instructor.biography ?? null,
          title: raw.instructor.title ?? raw.instructor.headline ?? null,
          coursesCount: raw.instructor.coursesCount ?? raw.instructor.courses_count ?? null,
          studentsCount: raw.instructor.studentsCount ?? raw.instructor.students_count ?? null,
          rating: raw.instructor.rating ?? raw.instructor.average_rating ?? null,
          socialLinks: Array.isArray(raw.instructor.socialLinks)
            ? raw.instructor.socialLinks
            : [],
        }
      : null,
    instructors: Array.isArray(raw.instructors)
      ? raw.instructors.map((instructor: Raw) => ({
          id: String(instructor.id),
          name: instructor.name ?? "",
          avatar: instructor.avatar ?? null,
          bio: instructor.bio ?? null,
          title: instructor.title ?? null,
        }))
      : [],
    category: raw.category
      ? {
          id: String(raw.category.id),
          name: raw.category.name,
          slug: raw.category.slug,
        }
      : null,
    studentsCount: raw.studentsCount ?? 0,
    sectionsCount: raw.sectionsCount ?? 0,
    lessonsCount: raw.lessonsCount ?? 0,
    publishedAt: raw.publishedAt ?? null,
    archivedAt: raw.archivedAt ?? null,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

function formatModule(raw: Raw): PublicCourseModule {
  return {
    id: String(raw.id),
    title: raw.title,
    description: raw.description ?? null,
    order: raw.order,
    status: raw.status ?? "draft",
    estimatedDuration: raw.estimatedDuration ?? null,
    sectionsCount: raw.sectionsCount ?? 0,
    sections: (raw.sections ?? []).map(formatSection),
    courseSessionId: raw.courseSessionId != null ? String(raw.courseSessionId) : null,
    courseSession: raw.courseSession
      ? {
          id: String(raw.courseSession.id),
          title: raw.courseSession.title ?? raw.title,
          sessionType: raw.courseSession.sessionType ?? "live",
          status: raw.courseSession.status ?? "scheduled",
          startsAtUtc: raw.courseSession.startsAtUtc ?? null,
          endsAtUtc: raw.courseSession.endsAtUtc ?? null,
          timezone: raw.courseSession.timezone ?? null,
          meetingUrl: raw.courseSession.meetingUrl ?? null,
          locationName: raw.courseSession.locationName ?? null,
          locationAddress: raw.courseSession.locationAddress ?? null,
          description: raw.courseSession.description ?? null,
        }
      : null,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

function formatSection(raw: Raw): PublicCourseSection {
  return {
    id: String(raw.id),
    title: raw.title,
    description: raw.description ?? null,
    order: raw.order ?? raw.sort_order ?? 0,
    durationMinutes: raw.durationMinutes ?? null,
    freePreview: raw.freePreview ?? false,
    locked: raw.locked ?? true,
    status: raw.status ?? "draft",
    lessonsCount: raw.lessonsCount ?? 0,
    lessons: (raw.lessons ?? []).map(formatLesson),
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

function formatLesson(raw: Raw): PublicCourseLesson {
  return {
    id: String(raw.id),
    title: raw.title,
    slug: raw.slug,
    shortDescription: raw.shortDescription ?? null,
    order: raw.order ?? raw.sort_order ?? 0,
    lessonType: raw.lessonType ?? raw.lesson_type ?? raw.type ?? "video",
    status: raw.status ?? "draft",
    visibility: raw.visibility ?? "private",
    durationSeconds: raw.durationSeconds ?? raw.duration_seconds ?? null,
    estimatedDuration: raw.estimatedDuration ?? raw.estimated_duration ?? null,
    freePreview: raw.freePreview ?? raw.free_preview ?? false,
    downloadable: raw.downloadable ?? false,
    featured: raw.featured ?? false,
    examId: raw.examId ?? raw.exam_id ?? null,
    filesCount: raw.filesCount ?? raw.files_count ?? 0,
    courseSessionId: raw.courseSessionId != null ? String(raw.courseSessionId) : raw.course_session_id != null ? String(raw.course_session_id) : null,
    externalUrl: raw.externalUrl ?? raw.external_url ?? raw.url ?? null,
    courseSession: raw.courseSession
      ? {
          id: String(raw.courseSession.id),
          title: raw.courseSession.title ?? raw.title,
          sessionType: raw.courseSession.sessionType ?? "live",
          status: raw.courseSession.status ?? "scheduled",
          startsAtUtc: raw.courseSession.startsAtUtc ?? null,
          endsAtUtc: raw.courseSession.endsAtUtc ?? null,
          timezone: raw.courseSession.timezone ?? null,
          meetingUrl: raw.courseSession.meetingUrl ?? null,
          locationName: raw.courseSession.locationName ?? null,
          locationAddress: raw.courseSession.locationAddress ?? null,
          description: raw.courseSession.description ?? null,
        }
      : null,
    publishedAt: raw.publishedAt ?? null,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

function formatRelated(raw: Raw): RelatedCourse {
  return {
    id: String(raw.id),
    title: raw.title,
    slug: raw.slug,
    subtitle: raw.subtitle ?? null,
    thumbnail: raw.thumbnail ?? null,
    coverImage: raw.coverImage ?? null,
    price: raw.price ?? null,
    discountPrice: raw.discountPrice ?? null,
    currency: raw.currency ?? null,
    pricingType: raw.pricingType ?? "free",
    difficulty: raw.difficulty ?? "beginner",
    studentsCount: raw.studentsCount ?? 0,
    lessonsCount: raw.lessonsCount ?? 0,
    duration: raw.duration ?? null,
    instructor: raw.instructor ? {
      id: String(raw.instructor.id),
      name: raw.instructor.name,
      avatar: raw.instructor.avatar ?? null,
    } : null,
    instructors: Array.isArray(raw.instructors)
      ? raw.instructors.map((instructor: Raw) => ({
          id: String(instructor.id),
          name: instructor.name ?? "",
          avatar: instructor.avatar ?? null,
          bio: instructor.bio ?? null,
          title: instructor.title ?? null,
        }))
      : [],
    category: raw.category ? {
      id: String(raw.category.id),
      name: raw.category.name,
      slug: raw.category.slug,
    } : null,
  };
}

export const publicCourseService = {
  async getBySlug(slug: string): Promise<PublicCourse | null> {
    const { data } = await api.get(`/public/courses/${slug}`);
    return data.data ? formatCourse(data.data) : null;
  },

  async getModules(slug: string): Promise<PublicCourseModule[]> {
    const { data } = await api.get(`/public/courses/${slug}/modules`);
    return (data.data ?? []).map(formatModule);
  },

  async getRelated(slug: string): Promise<RelatedCourse[]> {
    const { data } = await api.get(`/public/courses/${slug}/related`);
    return (data.data ?? []).map(formatRelated);
  },

  async checkEnrollment(slug: string): Promise<EnrollmentCheck> {
    try {
      const json = await tenantStudentFetch<{
        enrolled?: boolean;
        enrollment?: EnrollmentCheck["enrollment"];
      }>(`/public/courses/${slug}/enrollment`);
      return {
        enrolled: json.enrolled ?? false,
        enrollment: json.enrollment ?? null,
      };
    } catch {
      return { enrolled: false, enrollment: null };
    }
  },

  async getLessonVideo(slug: string, lessonId: string): Promise<PublicCourseLessonVideo | null> {
    try {
      const json = await tenantStudentFetch<{ data?: PublicCourseLessonVideo }>(
        `/public/courses/${slug}/lessons/${lessonId}/video`,
      );
      return json.data ?? null;
    } catch {
      return null;
    }
  },

  async getLessonFiles(slug: string, lessonId: string): Promise<PublicCourseLessonFiles | null> {
    try {
      const json = await tenantStudentFetch<{ data?: PublicCourseLessonFiles }>(
        `/public/courses/${slug}/lessons/${lessonId}/files`,
      );
      return json.data ?? null;
    } catch {
      return null;
    }
  },

  async startLessonProgress(lessonId: string): Promise<void> {
    await tenantStudentFetch(`/lessons/${lessonId}/progress/start`, { method: "POST" });
  },

  async updateLessonProgress(lessonId: string, progressPercent: number): Promise<void> {
    await tenantStudentFetch(`/lessons/${lessonId}/progress/update`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ progress_percent: Math.max(0, Math.min(100, Math.round(progressPercent))) }),
    });
  },

  async completeLessonProgress(lessonId: string): Promise<void> {
    await tenantStudentFetch(`/lessons/${lessonId}/progress/complete`, { method: "POST" });
  },

  async purchaseCourse(slug: string): Promise<{
    message: string;
    enrolled: boolean;
    amount: number;
    balance: number;
    enrollment: { id: string; status: string } | null;
  }> {
    const json = await tenantStudentFetch<{
      message: string;
      enrolled?: boolean;
      amount?: number;
      balance?: number;
      enrollment?: { id: string; status: string } | null;
    }>(`/public/courses/${slug}/enroll`, { method: "POST" });
    return {
      message: json.message,
      enrolled: json.enrolled ?? true,
      amount: json.amount ?? 0,
      balance: json.balance ?? 0,
      enrollment: json.enrollment ?? null,
    };
  },

  async createDirectPayment(slug: string, provider: string, paypalCurrency?: string): Promise<{
    paymentUrl: string;
    amount: number;
    currency: string;
  }> {
    const json = await tenantStudentFetch<{
      data: { payment_url: string; amount: number; currency: string };
    }>(`/public/courses/${slug}/direct-payment`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, ...(paypalCurrency ? { paypal_currency: paypalCurrency } : {}) }),
    });
    return {
      paymentUrl: json.data.payment_url,
      amount: json.data.amount,
      currency: json.data.currency,
    };
  },

  async getDirectCoursePaymentQuote(slug: string, provider?: string, paypalCurrency?: string): Promise<{
    amount: number;
    currency: string;
    countryCode: string;
    countryName: string;
    gatewayEnvironment: "test" | "live" | null;
    gatewayAmount: string | null;
    gatewayCurrency: string | null;
    gatewayExchangeRate: string | null;
    paypalCurrencies: string[];
  }> {
    const json = await tenantStudentFetch<{
      data: {
        amount: number;
        currency: string;
        country_code: string;
        country_name: string;
        gateway_environment?: "test" | "live";
        gateway_amount?: string;
        gateway_currency?: string;
        gateway_exchange_rate?: string;
        paypal_currencies?: string[];
      };
    }>(`/public/courses/${slug}/direct-payment/quote${provider
      ? `?provider=${encodeURIComponent(provider)}${paypalCurrency ? `&paypal_currency=${encodeURIComponent(paypalCurrency)}` : ""}`
      : ""}`);
    return {
      amount: json.data.amount,
      currency: json.data.currency,
      countryCode: json.data.country_code,
      countryName: json.data.country_name,
      gatewayEnvironment: json.data.gateway_environment ?? null,
      gatewayAmount: json.data.gateway_amount ?? null,
      gatewayCurrency: json.data.gateway_currency ?? null,
      gatewayExchangeRate: json.data.gateway_exchange_rate ?? null,
      paypalCurrencies: json.data.paypal_currencies ?? [],
    };
  },

  async getDirectPaymentStatus(reference: string): Promise<{
    status: "pending" | "paid" | "failed" | "expired";
    courseSlug: string | null;
    failureReason: string | null;
  }> {
    const json = await tenantStudentFetch<{
      data: {
        status: "pending" | "paid" | "failed" | "expired";
        course_slug: string | null;
        failure_reason: string | null;
      };
    }>(`/public/course-payments/${encodeURIComponent(reference)}`);
    return {
      status: json.data.status,
      courseSlug: json.data.course_slug,
      failureReason: json.data.failure_reason,
    };
  },
};
