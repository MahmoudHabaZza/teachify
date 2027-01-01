import { Suspense } from "react";
import dynamic from "next/dynamic";
import { PublicFooter } from "@/components/home/PublicFooter";
import { footerServerService } from "@/features/footer/server-services";
import { WhatsAppFloatButton } from "@/components/home/WhatsAppFloatButton";
import { InstallAppBannerMount } from "@/components/pwa/InstallAppBannerMount";
import { PublicNewsTicker } from "@/components/home/PublicNewsTicker";
import { NewsTickerLoading } from "@/components/home/NewsTickerLoading";

const PublicNavbar = dynamic(
  () => import("@/components/home/PublicNavbar").then((m) => m.PublicNavbar),
  { ssr: true }
);

const MobileSecondaryNav = dynamic(
  () => import("@/components/home/MobileSecondaryNav").then((m) => m.MobileSecondaryNav),
  { ssr: true }
);

/**
 * Public shell for tenant storefronts. The footer carries the tenant brand
 * alongside the platform developer credit, keeping the shell light and focused.
 */
async function PublicLayout({ children }: { children: React.ReactNode }) {
  const initialFooter = await footerServerService.getPublicFooter();

  return (
    <div className="community-theme flex min-h-screen flex-col bg-background">
      <Suspense fallback={<NewsTickerLoading />}>
        <PublicNewsTicker />
      </Suspense>
      <PublicNavbar />
      <MobileSecondaryNav />
      <InstallAppBannerMount />

      <main className="flex-1">{children}</main>

      <PublicFooter initialFooter={initialFooter} />
      <WhatsAppFloatButton />
    </div>
  );
}

export { PublicLayout };
