import { cache } from "react";
import { headers } from "next/headers";
import { resolveApiBaseUrl } from "@/config/env";
import type { PublicCourse, PublicCourseModule, RelatedCourse } from "./types";

// Raw API response shape (untyped from Laravel)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Raw = Record<string, any>;

/**
 * Server-side fetch helper that reads tenant headers from the incoming request
 * and forwards them to the Laravel API. This is needed because Zustand stores
 * (used by the browser axios interceptor) don't work in Server Components.
 */
async function serverFetch<T>(path: string): Promise<T> {
  const h = await headers();
  const tenantId = h.get("x-tenant-id") ?? "";
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(":")[0];
  const tenantDomain = h.get("x-tenant-domain") ?? host;
  const countryCode = h.get("cf-ipcountry")?.toUpperCase();

  const url = `${resolveApiBaseUrl()}${path}`;

  const res = await fetch(url, {
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(tenantId ? { "X-Tenant-ID": tenantId } : {}),
      ...(tenantDomain ? { "X-Tenant-Domain": tenantDomain } : {}),
      ...(countryCode && /^[A-Z]{2}$/.test(countryCode) ? { "CF-IPCountry": countryCode } : {}),
    },
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`API ${res.status}: ${path}`);
  }

  return res.json();
}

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

function formatSection(raw: Raw): { id: string; title: string; description: string | null; order: number; durationMinutes: number | null; freePreview: boolean; locked: boolean; status: string; lessonsCount: number; lessons: ReturnType<typeof formatLesson>[]; createdAt: string; updatedAt: string } {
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

function formatLesson(raw: Raw) {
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

/** Server-only public course API (reads tenant headers from next/headers). */
export const publicCourseServerService = {
  getBySlug: cache(async (slug: string): Promise<PublicCourse | null> => {
    try {
      const json = await serverFetch<{ data: Raw }>(`/public/courses/${slug}`);
      return json.data ? formatCourse(json.data) : null;
    } catch {
      return null;
    }
  }),

  getModules: cache(async (slug: string): Promise<PublicCourseModule[]> => {
    try {
      const json = await serverFetch<{ data: Raw[] }>(`/public/courses/${slug}/modules`);
      return (json.data ?? []).map(formatModule);
    } catch {
      return [];
    }
  }),

  getRelated: cache(async (slug: string): Promise<RelatedCourse[]> => {
    try {
      const json = await serverFetch<{ data: Raw[] }>(`/public/courses/${slug}/related`);
      return (json.data ?? []).map(formatRelated);
    } catch {
      return [];
    }
  }),
};
