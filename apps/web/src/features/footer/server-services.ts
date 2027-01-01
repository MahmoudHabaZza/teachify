import { cache } from "react";
import { headers } from "next/headers";
import { resolveApiBaseUrl } from "@/config/env";

/**
 * Server-side reader for the tenant's footer settings.
 *
 * The storefront footer must render the tenant's saved copy in the initial SSR
 * HTML — otherwise every page briefly flashes the platform's default school
 * footer (and hardcoded developer WhatsApp) before the client query resolves.
 * `cache: no-store` keeps edits visible immediately without a rebuild.
 */
export const footerServerService = {
  getPublicFooter: cache(async (): Promise<unknown | null> => {
    try {
      const h = await headers();
      const tenantId = h.get("x-tenant-id") ?? "";
      const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(":")[0];
      const tenantDomain = h.get("x-tenant-domain") ?? host;

      const response = await fetch(`${resolveApiBaseUrl()}/public/footer`, {
        headers: {
          Accept: "application/json",
          ...(tenantId ? { "X-Tenant-ID": tenantId } : {}),
          ...(tenantDomain ? { "X-Tenant-Domain": tenantDomain } : {}),
        },
        cache: "no-store",
      });

      if (!response.ok) return null;
      const data = (await response.json()) as { footer?: unknown };
      return data.footer ?? null;
    } catch {
      return null;
    }
  }),
};
