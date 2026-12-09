import { useQuery } from "@tanstack/react-query";
import { dashboardService } from "../services";
import type { DashboardQueryParams } from "../types";
import { useTenantStore } from "@/stores/tenant.store";

const dashboardKeys = {
  all: ["dashboard"] as const,
  stats: (params: DashboardQueryParams = {}) =>
    [...dashboardKeys.all, "stats", params] as const,
};

export function useDashboardStats(params: DashboardQueryParams = {}) {
  const storedTenantScope = useTenantStore((state) =>
    String(state.activeTenant?.id ?? state.domain ?? "unknown"),
  );
  const tenantScope = typeof window !== "undefined"
    ? window.location.hostname.toLowerCase()
    : storedTenantScope;

  return useQuery({
    queryKey: [...dashboardKeys.stats(params), tenantScope],
    queryFn: () => dashboardService.getStats(params),
    staleTime: 0,
    retry: 2,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  });
}

export { dashboardKeys };