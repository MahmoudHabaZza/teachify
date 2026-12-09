import { useQuery } from "@tanstack/react-query";
import { dashboardService } from "../services";
import type { DashboardQueryParams } from "../types";
import { useActiveTenant } from "@/hooks/useActiveTenant";

const dashboardKeys = {
  all: ["dashboard"] as const,
  stats: (params: DashboardQueryParams = {}) =>
    [...dashboardKeys.all, "stats", params] as const,
};

export function useDashboardStats(params: DashboardQueryParams = {}) {
  const { tenant } = useActiveTenant();
  const hostname = typeof window === "undefined"
    ? null
    : window.location.hostname.toLowerCase().replace(/^www\./, "");
  const tenantDomain = tenant?.domain.toLowerCase().replace(/^www\./, "") ?? null;
  const tenantId = tenant && hostname && hostname === tenantDomain ? tenant.id : null;

  return useQuery({
    queryKey: [...dashboardKeys.stats(params), tenantId ?? "unresolved"],
    queryFn: () => {
      if (tenantId === null) throw new Error("Tenant is not resolved yet.");
      return dashboardService.getStats(params, tenantId);
    },
    enabled: tenantId !== null,
    staleTime: 0,
    retry: 2,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  });
}

export { dashboardKeys };
