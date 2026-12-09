import { useQuery } from "@tanstack/react-query";
import { dashboardService } from "../services";
import type { DashboardQueryParams } from "../types";
import { useTenantContext } from "@/providers/TenantProvider";
import { useCurrentUser } from "@/hooks/useAuthStatus";

const dashboardKeys = {
  all: ["dashboard"] as const,
  stats: (tenantId: string, params: DashboardQueryParams = {}) =>
    [...dashboardKeys.all, tenantId, "stats", params] as const,
};

export function useDashboardStats(params: DashboardQueryParams = {}) {
  const { activeTenant, hydrated } = useTenantContext();
  const { status } = useCurrentUser();
  const tenantId = activeTenant?.id?.toString() ?? "";

  return useQuery({
    queryKey: dashboardKeys.stats(tenantId, params),
    queryFn: () => dashboardService.getStats(params),
    // Wait until the hostname tenant is synchronized into the API request
    // context; otherwise the first request can run without the tenant header.
    enabled: hydrated && Boolean(tenantId) && status === "authenticated",
    staleTime: 30_000,
    retry: 2,
    // Preserve the selected-period view while its request loads, but never
    // carry dashboard values across tenant changes.
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[1] === tenantId ? previousData : undefined,
  });
}

export { dashboardKeys };
