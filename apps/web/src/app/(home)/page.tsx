import dynamic from "next/dynamic";
import { getLocale } from "next-intl/server";
import { Suspense } from "react";
import { preload } from "react-dom";
import type { Metadata } from "next";
import { HydrationBoundary, dehydrate } from "@tanstack/react-query";
import { HeroSection } from "@/components/home/HeroSection";
import { HomeServicesSection } from "@/components/home/HomeServicesSection";
import { JsonLd } from "@/components/seo/JsonLd";
import { heroKeys } from "@/features/homepage/hero/query-keys";
import { heroServerService } from "@/features/homepage/hero/server-services";
import { whyChooseUsKeys } from "@/features/homepage/why-choose-us/keys";
import { whyChooseUsServerService } from "@/features/homepage/why-choose-us/server-services";
import { stagesKeys } from "@/features/homepage/educational-stages/keys";
import { stagesServerService } from "@/features/homepage/educational-stages/server-services";
import type { PublicStagesResponse } from "@/features/homepage/educational-stages/types";
import { communitySectionKeys } from "@/features/homepage/community/keys";
import { communitySectionServerService } from "@/features/homepage/community/server-services";
import { serviceServerService } from "@/features/services/server-services";
import type { ServiceRecord } from "@/features/services/types";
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

function SectionFallback({
  className,
  tone = "neutral",
}: {
  className?: string;
  tone?: "neutral" | "warm";
}) {
  return (
    <section
      aria-hidden="true"
      className={`relative w-full overflow-hidden py-12 sm:py-16 lg:py-24 ${className ?? ""}`}
      dir="rtl"
      style={{
        background:
          tone === "warm"
            ? "linear-gradient(170deg, color-mix(in srgb, var(--brand-secondary) 5%, hsl(var(--background))) 0%, hsl(var(--background)) 55%, color-mix(in srgb, var(--brand-primary) 4%, hsl(var(--background))) 100%)"
            : "hsl(var(--background))",
      }}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="h-8 w-48 animate-pulse rounded-lg bg-muted/60" />
        <div className="mt-4 h-4 max-w-xl animate-pulse rounded bg-muted/40" />
        <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((item) => (
            <div key={item} className="h-44 animate-pulse rounded-2xl border border-border/40 bg-card/50" />
          ))}
        </div>
      </div>
    </section>
  );
}

async function HomeWhyChooseUs({
  data,
}: {
  data: ReturnType<typeof whyChooseUsServerService.getPublicWhyChooseUs>;
}) {
  const whyChooseUs = await data;
  const queryClient = getQueryClient();
  if (whyChooseUs) {
    queryClient.setQueryData(whyChooseUsKeys.public, whyChooseUs);
  }

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <WhyChooseUsOrbit settings={whyChooseUs ?? undefined} />
    </HydrationBoundary>
  );
}

async function HomeEducationalStages({
  data,
}: {
  data: Promise<PublicStagesResponse | null>;
}) {
  const stages = await data;
  const queryClient = getQueryClient();
  if (stages) {
    queryClient.setQueryData(stagesKeys.public, stages);
  }

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <EducationalStagesSection />
    </HydrationBoundary>
  );
}

async function HomeCommunity({
  data,
}: {
  data: ReturnType<typeof communitySectionServerService.getPublicCommunitySection>;
}) {
  const communitySection = await data;
  const queryClient = getQueryClient();
  queryClient.setQueryData(communitySectionKeys.public, communitySection);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <PublicCommunitySection />
    </HydrationBoundary>
  );
}

async function HomeServices({ data }: { data: Promise<ServiceRecord[]> }) {
  const services = await data;
  if (services.length === 0) return null;

  return (
    <HomeServicesSection
      services={services.slice(0, 3)}
      totalCount={services.length}
    />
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
  // Start each below-the-fold request independently so a slow stats/community
  // endpoint cannot hold the two main homepage sections behind one boundary.
  const whyChooseUsData = whyChooseUsServerService.getPublicWhyChooseUs();
  const servicesData = serviceServerService.getPublicServices();
  const stagesData = stagesServerService.getPublicStages();
  const communityData = communitySectionServerService.getPublicCommunitySection();
  const [hero, tenant, origin] = await Promise.all([
    heroServerService.getPublicHero(),
    getTenantSeoContext(),
    getRequestOrigin(),
  ]);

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
      <Suspense fallback={<SectionFallback className="min-h-[600px]" tone="warm" />}>
        <HomeWhyChooseUs data={whyChooseUsData} />
      </Suspense>
      <Suspense fallback={null}>
        <HomeServices data={servicesData} />
      </Suspense>
      <Suspense fallback={<SectionFallback className="min-h-[700px]" tone="warm" />}>
        <HomeEducationalStages data={stagesData} />
      </Suspense>
      <Suspense fallback={<SectionFallback className="min-h-[500px]" />}>
        <HomeCommunity data={communityData} />
      </Suspense>
    </HydrationBoundary>
  );
}

export default HomePage;
