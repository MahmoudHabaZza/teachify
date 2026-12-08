"use client";

import { useQuery } from "@tanstack/react-query";
import { useActiveTenant } from "@/hooks/useActiveTenant";
import { paymentHistoryService } from "./service";
import type { PaymentHistoryFilters } from "./types";

export const paymentHistoryKeys = {
  all: ["teacher-payment-history"] as const,
  list: (tenantId: string, filters: PaymentHistoryFilters) =>
    [...paymentHistoryKeys.all, tenantId, filters] as const,
};

export function usePaymentHistory(filters: PaymentHistoryFilters) {
  const { tenant } = useActiveTenant();
  const tenantId = tenant?.id != null ? String(tenant.id) : "no-tenant";

  return useQuery({
    queryKey: paymentHistoryKeys.list(tenantId, filters),
    queryFn: () => paymentHistoryService.list(filters),
    enabled: tenantId !== "no-tenant",
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
    staleTime: 5_000,
  });
}
