import type { Metadata, Viewport } from "next";
import { Almarai, Cairo, Inter } from "next/font/google";
import { getLocale } from "next-intl/server";
import { headers } from "next/headers";
import "./globals.css";
import "@/components/home/contact-topbar.css";
import { AppProviders } from "@/providers/AppProviders";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ThemeScript } from "@/components/ThemeScript";
import { BrandThemeSSR } from "@/components/layout/BrandThemeSSR";
import { TenantDocumentMeta } from "@/components/layout/TenantDocumentMeta";
import {
  getRobotsPolicy,
  getSiteDescription,
  getSiteName,
  getSiteTitleTemplate,
  getVerificationTokens,
  robotsRulesForPolicy,
} from "@/lib/seo/metadata";
import { getTenantSeoContext } from "@/lib/seo/tenant-context";
import { getRequestOrigin, resolveAssetUrl } from "@/lib/seo/url";
import { buildPwaMetadata } from "@/lib/pwa/metadata";
import {
  adaptGeomaticsCopyDeep,
  adaptGeomaticsText,
  isGeomaticsTenant,
  isGeomaticsTenantContext,
} from "@/lib/tenant-copy";
import { resolvePlatformThemeColor } from "@/lib/pwa/manifest";
import {
  getFontCssUrl,
  buildFontStack,
  resolveTenantFont,
} from "@/features/settings/constants/google-fonts";
import { loadTenantFontAssets } from "@/lib/fonts/tenant-font-assets";
import { defaultLocale, isAppLocale, isRtl } from "@/i18n/config";
import { translateUiText } from "@/i18n/translate";
import { LocaleApplier } from "@/components/locale/LocaleApplier";
import { LocaleClientProvider } from "@/providers/LocaleClientProvider";
import {
  TENANT_FONT_STYLE_ID,
  TENANT_FONT_LINK_ID,
  TENANT_FONT_PRELOAD_ATTRIBUTE,
} from "@/lib/fonts/tenant-font-dom";

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  variable: "--font-cairo-local",
  display: "swap",
});

const almarai = Almarai({
  subsets: ["arabic", "latin"],
  weight: ["300", "400", "700"],
  // Keep the bundled face under its own variable. `--font-display` is a
  // semantic slot that follows the tenant font (see below); using it here
  // made Almarai circular once a font was selected.
  variable: "--font-almarai-local",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter-local",
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const [tenant, origin, locale] = await Promise.all([
    getTenantSeoContext(),
    getRequestOrigin(),
    getLocale(),
  ]);
  const siteName = translateUiText(getSiteName(tenant), locale);
  const description = translateUiText(
    isGeomaticsTenant(tenant?.slug)
      ? adaptGeomaticsText(getSiteDescription(tenant))
      : getSiteDescription(tenant),
    locale,
  );
  const logo = resolveAssetUrl(
    tenant?.seo?.ogImage ?? tenant?.branding?.logo ?? null,
    origin,
  );
  const twitterImage = resolveAssetUrl(tenant?.seo?.twitterImage ?? logo, origin);
  const verification = getVerificationTokens(tenant);

  return {
    metadataBase: new URL(origin),
    title: {
      default: siteName,
      template: translateUiText(
        getSiteTitleTemplate(tenant) ?? `%s | ${siteName}`,
        locale,
      ),
    },
    description,
    robots: robotsRulesForPolicy(getRobotsPolicy(tenant)),
    ...(verification.google || verification.bing
      ? {
          verification: {
            ...(verification.google ? { google: verification.google } : {}),
            ...(verification.bing
              ? { other: { "msvalidate.01": verification.bing } }
              : {}),
          },
        }
      : {}),
    openGraph: {
      type: "website",
      locale: locale === "ar" ? "ar_SA" : "en_US",
      siteName,
      title: siteName,
      description,
      url: origin,
      ...(logo
        ? { images: [{ url: logo, alt: siteName, width: 512, height: 512 }] }
        : {}),
    },
    twitter: {
      card: twitterImage ? "summary_large_image" : "summary",
      title: siteName,
      description,
      ...(twitterImage ? { images: [twitterImage] } : {}),
    },
    ...buildPwaMetadata(tenant, origin),
  };
}

export async function generateViewport(): Promise<Viewport> {
  const tenant = await getTenantSeoContext();
  return {
    themeColor: resolvePlatformThemeColor(tenant),
  };
}

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const requestedLocale = await getLocale();
  const locale = isAppLocale(requestedLocale) ? requestedLocale : defaultLocale;
  const headersList = await headers();
  const serverHostname = headersList.get("x-hostname") ?? "";
  const savedTheme = headersList
    .get("cookie")
    ?.match(/(?:^|;\s*)teachify-theme=(dark|light)(?=;|$)/g)
    ?.at(-1)
    ?.split("=")[1];
  const initialTheme = savedTheme === "dark" ? "dark" : "light";
  const tenantContextRaw = headersList.get("x-tenant-context");
  let tenantContext = null;

  if (tenantContextRaw) {
    try {
      const parsed = JSON.parse(Buffer.from(tenantContextRaw, "base64").toString("utf-8"));
      tenantContext = isGeomaticsTenantContext(parsed)
        ? adaptGeomaticsCopyDeep(parsed)
        : parsed;
    } catch (e) {
      console.error("Failed to parse tenant context from header", e);
    }
  }

  const [tenant, origin] = await Promise.all([getTenantSeoContext(), getRequestOrigin()]);
  const faviconUrl = resolveAssetUrl(tenant?.branding?.favicon ?? null, origin);
  // One font for every surface: the site editor mirrors the value into both
  // branding rows, but accept either shape so a legacy/default payload still
  // renders the tenant's choice on the public site.
  const tenantFont = resolveTenantFont(
    tenant?.branding,
    tenant?.platform_branding,
    tenant?.platformBranding,
  );
  const fontCssUrl = getFontCssUrl(tenantFont);
  const fontAssets = fontCssUrl ? await loadTenantFontAssets(fontCssUrl) : null;
  const fallbackFontStack =
    locale === "en"
      ? 'var(--font-inter-local), "Inter", "system-ui", "sans-serif"'
      : 'var(--font-cairo-local), "Cairo", "system-ui", "sans-serif"';
  const fontStack = buildFontStack(tenantFont) ?? fallbackFontStack;

  return (
    <html
      lang={locale}
      dir={isRtl(locale) ? "rtl" : "ltr"}
      className={`${cairo.variable} ${almarai.variable} ${inter.variable} h-full theme-initializing${initialTheme === "dark" ? " dark" : ""}`}
      data-theme={initialTheme}
      data-locale={locale}
      data-tenant-font={tenantFont ? "true" : undefined}
      style={
        {
          "--font-sans": fontStack,
          // Headings use the same face once the teacher picks one; without a
          // saved font keep the built-in display face as before.
          "--font-display": tenantFont
            ? fontStack
            : locale === "en"
              ? 'var(--font-inter-local), "Inter", "system-ui", "sans-serif"'
              : 'var(--font-almarai-local), "Almarai", "system-ui", "sans-serif"',
          colorScheme: initialTheme,
        } as React.CSSProperties
      }
      suppressHydrationWarning
    >
      <head>
        {/* The chosen favicon must be in the first HTML response. Creating it
            only after hydration made the browser tab icon change ~0.5s in. */}
        {faviconUrl && (
          <link id="tenant-favicon" rel="icon" href={faviconUrl} />
        )}
        {fontCssUrl && (
          <>
            <link rel="preconnect" href="https://fonts.googleapis.com" />
            <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
            {fontAssets ? (
              <>
                <style
                  id={TENANT_FONT_STYLE_ID}
                  data-font-family={tenantFont ?? ""}
                  dangerouslySetInnerHTML={{ __html: fontAssets.css }}
                />
                {fontAssets.preloadUrls.map((url) => (
                  <link
                    key={url}
                    rel="preload"
                    as="font"
                    type="font/woff2"
                    href={url}
                    crossOrigin="anonymous"
                    data-tenant-font-preload={tenantFont ?? ""}
                  />
                ))}
              </>
            ) : (
              <link
                id={TENANT_FONT_LINK_ID}
                rel="stylesheet"
                href={fontCssUrl}
                fetchPriority="high"
              />
            )}
          </>
        )}
        <style>{'html[data-locale="en"]:not([data-locale-ready="true"]) body{visibility:hidden}'}</style>
        <ThemeScript />
        {/* Brand colors server-rendered so the first paint is already correct
            (kills the ~1s flash of the globals.css fallback colors). */}
        <BrandThemeSSR />
      </head>
      <body className="min-h-full bg-background font-sans antialiased" suppressHydrationWarning>
        <ErrorBoundary>
          <LocaleClientProvider initialLocale={locale}>
            <LocaleApplier />
            <AppProviders 
              serverHostname={serverHostname}
              tenantContext={tenantContext ?? tenant}
            >
              <TenantDocumentMeta />
              {children}
            </AppProviders>
          </LocaleClientProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
