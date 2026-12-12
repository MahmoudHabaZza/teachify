import { resolveApiBaseUrl, resolveApiUrl } from "@/config/env";
import { api } from "@/services/api/axios";
import { getApiRequestContext } from "@/services/api/request-context";
import type { ProjectPayload, ProjectRecord } from "./types";

function readCookie(name: string): string | null {
  const prefix = `${encodeURIComponent(name)}=`;
  const item = document.cookie.split("; ").find((cookie) => cookie.startsWith(prefix));
  if (!item) return null;
  try { return decodeURIComponent(item.slice(prefix.length)); } catch { return item.slice(prefix.length); }
}

export const tenantProjectsApi = {
  async list(): Promise<ProjectRecord[]> {
    const { data } = await api.get<{ projects?: ProjectRecord[] }>("/projects");
    return data.projects ?? [];
  },
  async uploadImage(file: File): Promise<string> {
    const form = new FormData();
    form.append("file", file);
    const { accessToken, tenantId, tenantDomain } = getApiRequestContext();
    const headers: Record<string, string> = { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" };
    if (tenantId) headers["X-Tenant-ID"] = tenantId;
    else if (tenantDomain) headers["X-Tenant-Domain"] = tenantDomain;
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    const xsrf = readCookie("XSRF-TOKEN");
    if (xsrf) headers["X-XSRF-TOKEN"] = xsrf;
    const response = await fetch(`${resolveApiBaseUrl()}/projects/upload-image`, { method: "POST", headers, body: form, credentials: "include" });
    const body = await response.json().catch(() => ({})) as { data?: { url?: string }; message?: string; errors?: Record<string, string[]> };
    if (!response.ok || !body.data?.url) throw new Error(Object.values(body.errors ?? {}).flat()[0] ?? body.message ?? "تعذر رفع صورة المشروع.");
    return new URL(body.data.url, resolveApiUrl()).toString();
  },
  async create(payload: ProjectPayload): Promise<ProjectRecord> {
    const { data } = await api.post<{ project: ProjectRecord }>("/projects", payload);
    return data.project;
  },
  async update(id: number, payload: ProjectPayload): Promise<ProjectRecord> {
    const { data } = await api.put<{ project: ProjectRecord }>(`/projects/${id}`, payload);
    return data.project;
  },
  async remove(id: number): Promise<void> { await api.delete(`/projects/${id}`); },
};
