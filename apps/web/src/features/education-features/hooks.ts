"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTenantStore } from "@/stores/tenant.store";
import { useActiveTenant } from "@/hooks/useActiveTenant";
import { educationFeaturesService } from "./services";
import type { EducationFeatureFlags } from "./types";

export const EDUCATION_FEATURES_QUERY_KEY = ["education-features"] as const;

export function useEducationFeatures() {
  const { tenant, hydrated } = useActiveTenant();
  const tenantId = tenant?.id != null ? String(tenant.id) : "no-tenant";

  return useQuery({
    queryKey: [...EDUCATION_FEATURES_QUERY_KEY, tenantId],
    queryFn: () => educationFeaturesService.get(),
    enabled: hydrated && tenantId !== "no-tenant",
  });
}

export function useUpdateEducationFeatures() {
  const qc = useQueryClient();
  const { tenant } = useActiveTenant();
  const tenantId = tenant?.id != null ? String(tenant.id) : "no-tenant";

  return useMutation({
    mutationFn: (flags: Partial<EducationFeatureFlags>) =>
      educationFeaturesService.update(flags),
    onSuccess: (flags) => {
      qc.setQueryData([...EDUCATION_FEATURES_QUERY_KEY, tenantId], flags);
      const store = useTenantStore.getState();
      const tenant = store.activeTenant;
      if (tenant && String(tenant.id) === tenantId) {
        store.setActiveTenant({
          ...tenant,
          feature_flags: { ...tenant.feature_flags, ...flags },
        });
      }
    },
  });
}
