import { NextResponse } from "next/server";
import { buildUrlsetXml, publicEntry, sitemapXmlHeaders } from "@/lib/seo/sitemap";
import { getRequestOrigin } from "@/lib/seo/url";
import { getTenantSeoContext } from "@/lib/seo/tenant-context";

export const dynamic = "force-dynamic";

/**
 * Static sitemap (`/sitemap-core.xml`): homepage, about page and course
 * catalog for the current tenant.
 *
 * Tenants that disable the "include default pages" sitemap setting opt out of
 * these always-public routes; tenant course pages stay covered by the
 * `/sitemap-courses/{n}` chunks referenced from `/sitemap.xml`.
 */
export async function GET() {
  const [origin, tenant] = await Promise.all([getRequestOrigin(), getTenantSeoContext()]);
  const includeDefault = tenant?.seo?.sitemapIncludeDefault !== false;

  const entries = includeDefault
    ? [
        publicEntry(origin, "/", { changeFrequency: "daily", priority: 1 }),
        publicEntry(origin, "/about", { changeFrequency: "monthly", priority: 0.8 }),
        publicEntry(origin, "/courses", { changeFrequency: "daily", priority: 0.9 }),
      ]
    : [];

  if (includeDefault && tenant?.feature_flags?.has_blog) {
    entries.push(publicEntry(origin, "/blog", { changeFrequency: "daily", priority: 0.7 }));
  }

  return new NextResponse(buildUrlsetXml(entries), {
    headers: sitemapXmlHeaders(),
  });
}
