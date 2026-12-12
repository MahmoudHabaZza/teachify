import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { HydrationBoundary, dehydrate } from "@tanstack/react-query";
import { getQueryClient } from "@/lib/get-query-client";
import { routes } from "@/constants/routes";
import { buildSeoMetadata } from "@/lib/seo/metadata";
import { getTenantSeoContext } from "@/lib/seo/tenant-context";
import { canonicalUrl, getRequestOrigin } from "@/lib/seo/url";
import { catalogKeys } from "@/features/course-catalog/keys";
import { catalogServerService } from "@/features/course-catalog/server-services";
import type {
  CatalogFilters,
  CatalogPricingFilter,
  CatalogSort,
} from "@/features/course-catalog/types";
import { CatalogPage } from "@/features/course-catalog/components/CatalogPage";
import { coursesPageKeys } from "@/features/homepage/courses-page/keys";
import { coursesPageServerService } from "@/features/homepage/courses-page/server-services";
import { mergeCoursesPageSettings } from "@/features/homepage/courses-page/types";

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value ?? undefined;
}

export async function generateMetadata(): Promise<Metadata> {
  const [tenant, origin] = await Promise.all([getTenantSeoContext(), getRequestOrigin()]);

  return buildSeoMetadata(
    {
      title: "جميع الكورسات",
      description:
        "استعرض جميع الدورات التعليمية المتاحة، وصفِّ النتائج حسب المدرّس أو السعر، وابدأ رحلة تعلّم جديدة.",
      canonical: canonicalUrl(origin, routes.publicCourse),
    },
    tenant,
    origin, await getLocale()
  );
}

export default async function CoursesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const tenant = await getTenantSeoContext();

  const initialFilters: CatalogFilters = {
    search: firstParam(sp.search) || undefined,
    teacherId: firstParam(sp.instructor_id) || undefined,
    pricing: (firstParam(sp.pricing_type) as CatalogPricingFilter) || undefined,
    sort: (firstParam(sp.sort) as CatalogSort) || undefined,
    educationalStageId: tenant?.feature_flags?.has_educational_stages !== false && firstParam(sp.educational_stage_id)
      ? Number(firstParam(sp.educational_stage_id))
      : undefined,
  };
  const initialPage = Math.max(1, Number(firstParam(sp.page)) || 1);

  const queryClient = getQueryClient();

  const [courses, coursesPageSettings] = await Promise.all([
    catalogServerService.getCourses(initialFilters, initialPage),
    coursesPageServerService.getPublicCoursesPage(),
  ]);

  if (courses) {
    queryClient.setQueryData(catalogKeys.courses(initialFilters, initialPage), courses);
  }
  if (coursesPageSettings) {
    queryClient.setQueryData(coursesPageKeys.public, coursesPageSettings);
  }

  const mergedCoursesPageSettings = mergeCoursesPageSettings(coursesPageSettings);

  const origin = await getRequestOrigin();

  const hasFilters = Boolean(
    initialFilters.search ||
      initialFilters.teacherId ||
      initialFilters.pricing ||
      initialFilters.educationalStageId ||
      initialFilters.sort ||
      initialPage > 1,
  );

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "جميع الكورسات",
    numberOfItems: courses?.total ?? 0,
    itemListElement: (courses?.data ?? []).map((course, index) => ({
      "@type": "ListItem",
      position: index + 1,
      item: {
        "@type": "Course",
        name: course.title,
        url: `${origin}/courses/${course.slug}`,
      },
    })),
  };

  const stateKey = Object.entries(sp)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => `${key}=${encodeURIComponent(Array.isArray(value) ? value.join(",") : String(value))}`)
    .join("&");

  return (
    <>
      {!hasFilters && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      )}
      <HydrationBoundary state={dehydrate(queryClient)}>
        <CatalogPage
          key={stateKey}
          initialFilters={initialFilters}
          initialPage={initialPage}
          design={mergedCoursesPageSettings.design}
        />
      </HydrationBoundary>
    </>
  );
}
