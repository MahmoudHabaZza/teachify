"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTenantStore } from "@/stores/tenant.store";
import { educationFeaturesService } from "./services";
import type { EducationFeatureFlags } from "./types";

export const EDUCATION_FEATURES_QUERY_KEY = ["education-features"] as const;

export function useEducationFeatures() {
  return useQuery({
    queryKey: EDUCATION_FEATURES_QUERY_KEY,
    queryFn: () => educationFeaturesService.get(),
  });
}

export function useUpdateEducationFeatures() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (flags: Partial<EducationFeatureFlags>) =>
      educationFeaturesService.update(flags),
    onSuccess: (flags) => {
      qc.setQueryData(EDUCATION_FEATURES_QUERY_KEY, flags);
      const store = useTenantStore.getState();
      const tenant = store.activeTenant;
      if (tenant) {
        store.setActiveTenant({
          ...tenant,
          feature_flags: { ...tenant.feature_flags, ...flags },
        });
      }
    },
  });
}
