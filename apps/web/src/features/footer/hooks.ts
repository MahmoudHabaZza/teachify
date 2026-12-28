"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { footerService } from "./services";
import { footerKeys } from "./query-keys";
import type { FooterSettings } from "./types";
import { mergeFooterSettings } from "./types";
import { useActiveTenant } from "@/hooks/useActiveTenant";
import { isGeomaticsTenant } from "@/lib/tenant-copy";

export function useMergedPublicFooter() {
  const { data, ...rest } = useQuery({
    queryKey: footerKeys.public,
    queryFn: footerService.getPublicFooter,
    staleTime: 60_000,
  });
  const { tenant } = useActiveTenant();
  const adaptGeomatics = tenant ? isGeomaticsTenant(tenant.slug) : false;
  return { data: mergeFooterSettings(data, adaptGeomatics), ...rest };
}

export function useFooterSettings() {
  const { data, ...rest } = useQuery({
    queryKey: footerKeys.settings,
    queryFn: footerService.getFooterSettings,
  });
  const { tenant } = useActiveTenant();
  const adaptGeomatics = tenant ? isGeomaticsTenant(tenant.slug) : false;
  return { data: mergeFooterSettings(data, adaptGeomatics), ...rest };
}

export function useUpdateFooterSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (settings: FooterSettings) => footerService.updateFooterSettings(settings),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: footerKeys.settings });
      qc.invalidateQueries({ queryKey: footerKeys.public });
      toast.success("تم حفظ محتوى الفوتر");
    },
    onError: () => toast.error("تعذّر حفظ محتوى الفوتر"),
  });
}
