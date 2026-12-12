import { useQuery } from "@tanstack/react-query";
import { dashboardService } from "../services";
import type { DashboardQueryParams } from "../types";
import { useActiveTenant } from "@/hooks/useActiveTenant";
import { useCurrentUser } from "@/hooks/useAuthStatus";

const dashboardKeys = {
  all: ["dashboard"] as const,
  stats: (tenantId: string, params: DashboardQueryParams = {}) =>
    [...dashboardKeys.all, tenantId, "stats", params] as const,
};

export function useDashboardStats(params: DashboardQueryParams = {}) {
  const { tenant, hydrated } = useActiveTenant();
  const { status } = useCurrentUser();
  const hostname = typeof window === "undefined"
    ? null
    : window.location.hostname.toLowerCase().replace(/^www\./, "");
  const tenantDomain = tenant?.domain.toLowerCase().replace(/^www\./, "") ?? null;
  const tenantId = tenant && hostname && hostname === tenantDomain
    ? String(tenant.id)
    : "";

  return useQuery({
    queryKey: dashboardKeys.stats(tenantId, params),
    queryFn: () => {
      if (!tenantId) throw new Error("Tenant is not resolved for this hostname.");
      return dashboardService.getStats(params, Number(tenantId));
    },
    // Wait for tenant state and auth hydration before requesting protected stats.
    enabled: hydrated && status === "authenticated" && Boolean(tenantId),
    staleTime: 0,
    retry: 2,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
    // Keep same-tenant values visible while filters refresh; never cross tenants.
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[1] === tenantId ? previousData : undefined,
  });
}

export { dashboardKeys };
