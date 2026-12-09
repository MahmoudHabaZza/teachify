import { cache } from "react";
import { headers } from "next/headers";
import { resolveApiBaseUrl } from "@/config/env";
import type { ProjectRecord } from "./types";

async function serverFetch<T>(path: string): Promise<T | null> {
  try {
    const requestHeaders = await headers();
    const tenantId = requestHeaders.get("x-tenant-id") ?? "";
    const host = (requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "").split(":")[0];
    const tenantDomain = requestHeaders.get("x-tenant-domain") ?? host;
    const response = await fetch(`${resolveApiBaseUrl()}${path}`, {
      headers: { Accept: "application/json", ...(tenantId ? { "X-Tenant-ID": tenantId } : {}), ...(tenantDomain ? { "X-Tenant-Domain": tenantDomain } : {}) },
      cache: "no-store",
    });
    if (!response.ok) return null;
    return await response.json() as T;
  } catch { return null; }
}

export const projectServerService = {
  getPublicProjects: cache(async (): Promise<ProjectRecord[]> => {
    const data = await serverFetch<{ projects?: ProjectRecord[] }>("/public/projects");
    return data?.projects ?? [];
  }),
  getPublicProject: cache(async (slug: string): Promise<ProjectRecord | null> => {
    const data = await serverFetch<{ project?: ProjectRecord }>(`/public/projects/${encodeURIComponent(slug)}`);
    return data?.project ?? null;
  }),
};
