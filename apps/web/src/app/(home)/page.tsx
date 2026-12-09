import dynamic from "next/dynamic";
import { getLocale } from "next-intl/server";
import { Suspense } from "react";
import { preload } from "react-dom";
import type { Metadata } from "next";
import { HydrationBoundary, dehydrate } from "@tanstack/react-query";
import { HeroSection } from "@/components/home/HeroSection";
import { JsonLd } from "@/components/seo/JsonLd";
import { heroKeys } from "@/features/homepage/hero/query-keys";
import { heroServerService } from "@/features/homepage/hero/server-services";
import { whyChooseUsKeys } from "@/features/homepage/why-choose-us/keys";
import { whyChooseUsServerService } from "@/features/homepage/why-choose-us/server-services";
import { stagesKeys } from "@/features/homepage/educational-stages/keys";
import { stagesServerService } from "@/features/homepage/educational-stages/server-services";
import { communitySectionKeys } from "@/features/homepage/community/keys";
import { communitySectionServerService } from "@/features/homepage/community/server-services";
import { serviceServerService } from "@/features/services/server-services";
import { servicesKeys } from "@/features/services/keys";
import type { ServiceRecord } from "@/features/services/types";
import { projectServerService } from "@/features/projects/server-services";
import type { ProjectRecord } from "@/features/projects/types";
import { getQueryClient } from "@/lib/get-query-client";
import { routes } from "@/constants/routes";
import {
  buildSeoMetadata,
  getHomepageDescription,
  getHomepageTitle,
  getSiteName,
} from "@/lib/seo/metadata";
import { organizationJsonLd, webSiteJsonLd } from "@/lib/seo/jsonld";
import { getTenantSeoContext } from "@/lib/seo/tenant-context";
import { canonicalUrl, getRequestOrigin } from "@/lib/seo/url";
import { toAbsoluteAssetUrl } from "@/lib/url";

const WhyChooseUsOrbit = dynamic(
  () => import("@/components/home/WhyChooseUsOrbit").then((m) => m.WhyChooseUsOrbit),
  { ssr: true }
);

const EducationalStagesSection = dynamic(
  () => import("@/components/home/educational-stages/EducationalStagesSection").then((m) => m.EducationalStagesSection),
  { ssr: true }
);

const PublicCommunitySection = dynamic(
  () => import("@/features/homepage/community/components/PublicCommunitySection").then((m) => m.PublicCommunitySection),
  { ssr: true }
);

const PublicServicesSection = dynamic(
  () => import("@/features/homepage/services/PublicServicesSection").then((m) => m.PublicServicesSection),
  { ssr: true }
);

const ProjectsSection = dynamic(
  () => import("@/features/homepage/projects/ProjectsSection").then((m) => m.ProjectsSection),
  { ssr: true }
);

function SectionFallback({ className }: { className?: string }) {
  return (
    <section className={`relative w-full overflow-hidden py-12 sm:py-16 lg:py-24 ${className ?? ""}`} dir="rtl">
      <div className="mx-auto flex min-h-[300px] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted-foreground/20 border-t-muted-foreground/40" />
      </div>
    </section>
  );
}

function getHomeSectionsData(includeServices: boolean, includeStages: boolean, includeProjects: boolean) {
  return Promise.all([
    whyChooseUsServerService.getPublicWhyChooseUs(),
    includeStages ? stagesServerService.getPublicStages() : Promise.resolve(null),
    includeStages ? stagesServerService.getPublicStagesStats() : Promise.resolve(null),
    communitySectionServerService.getPublicCommunitySection(),
    includeServices
      ? serviceServerService.getPublicServices()
      : Promise.resolve<ServiceRecord[]>([]),
    includeProjects ? projectServerService.getPublicProjects() : Promise.resolve<ProjectRecord[]>([]),
  ]);
}

type HomeSectionsData = Awaited<ReturnType<typeof getHomeSectionsData>>;

async function HomeSections({
  data,
  tenantName,
  stagesEnabled,
  projectsEnabled,
}: {
  data: Promise<HomeSectionsData>;
  tenantName?: string;
  stagesEnabled: boolean;
  projectsEnabled: boolean;
}) {
  const [whyChooseUs, stages, stageStats, communitySection, services, projects] = await data;
  const queryClient = getQueryClient();

  if (whyChooseUs) {
    queryClient.setQueryData(whyChooseUsKeys.public, whyChooseUs);
  }
  if (stages) {
    queryClient.setQueryData(stagesKeys.public, stages);
  }
  if (stageStats) {
    queryClient.setQueryData(stagesKeys.statsAll, stageStats);
  }
  queryClient.setQueryData(communitySectionKeys.public, communitySection);
  if (services.length > 0) {
    queryClient.setQueryData(servicesKeys.public, services);
  }

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <Suspense fallback={<SectionFallback />}>
        <WhyChooseUsOrbit stagesEnabled={stagesEnabled} />
      </Suspense>
      {services.length > 0 && (
        <Suspense fallback={<SectionFallback />}>
          <PublicServicesSection services={services} tenantName={tenantName} />
        </Suspense>
      )}
      {projectsEnabled && projects.length > 0 && <ProjectsSection projects={projects} tenantName={tenantName} />}
      {stagesEnabled && (
        <Suspense fallback={<SectionFallback />}>
          <EducationalStagesSection />
        </Suspense>
      )}
      <Suspense fallback={<SectionFallback />}>
        <PublicCommunitySection />
      </Suspense>
    </HydrationBoundary>
  );
}

export async function generateMetadata(): Promise<Metadata> {
  const [tenant, origin, hero] = await Promise.all([
    getTenantSeoContext(),
    getRequestOrigin(),
    heroServerService.getPublicHero(),
  ]);

  const siteName = getSiteName(tenant);
  const homepageTitle = getHomepageTitle(tenant);
  const homepageDescription = getHomepageDescription(tenant);
  const description =
    homepageDescription ||
    hero?.subtitle?.trim() ||
    `استكشف ${siteName} — دورات تعليمية ومناهج شرح للمراحل الدراسية المختلفة عبر الإنترنت`;

  return buildSeoMetadata(
    {
      title: { absolute: homepageTitle || siteName },
      description,
      canonical: canonicalUrl(origin, routes.home),
      ogImage: hero?.teacherImage || null,
      ogImageAlt: hero?.teacherName || siteName,
    },
    tenant,
    origin, await getLocale()
  );
}

async function HomePage() {
  const tenantPromise = getTenantSeoContext();
  const heroPromise = heroServerService.getPublicHero();
  const originPromise = getRequestOrigin();

  // Resolve the tenant first so the catalogue is only fetched for storefronts
  // where the services section is actually enabled. The hero request keeps
  // running in parallel while the tenant resolves.
  const tenant = await tenantPromise;
  const stagesEnabled = tenant?.feature_flags?.has_educational_stages !== false;
  const sectionsData = getHomeSectionsData(
    tenant?.feature_flags?.has_services === true,
    stagesEnabled,
    tenant?.feature_flags?.has_projects === true,
  );

  const [hero, origin] = await Promise.all([heroPromise, originPromise]);

  // Start fetching the above-the-fold teacher portrait while React streams the
  // rest of the page. HeroTeacherPhoto uses this exact URL in its first render.
  const heroImage = toAbsoluteAssetUrl(hero?.teacherImage);
  if (heroImage) {
    preload(heroImage, { as: "image", fetchPriority: "high" });
  }

  const queryClient = getQueryClient();
  if (hero) queryClient.setQueryData(heroKeys.public, hero);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <JsonLd data={organizationJsonLd(tenant, origin)} />
      <JsonLd data={webSiteJsonLd(tenant, origin)} />
      <HeroSection initialHero={hero} />
      <Suspense fallback={<SectionFallback className="min-h-[900px]" />}>
        <HomeSections data={sectionsData} tenantName={tenant?.name} stagesEnabled={stagesEnabled} projectsEnabled={tenant?.feature_flags?.has_projects === true} />
      </Suspense>
    </HydrationBoundary>
  );
}

export default HomePage;
