"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { coursesPageService } from "./services";
import { coursesPageKeys } from "./keys";
import type { CoursesPageSettings } from "./types";

export function usePublicCoursesPage() {
  return useQuery({
    queryKey: coursesPageKeys.public,
    queryFn: coursesPageService.getPublicCoursesPage,
    staleTime: 60_000,
  });
}

export function useCoursesPageSettings() {
  return useQuery({
    queryKey: coursesPageKeys.settings,
    queryFn: coursesPageService.getCoursesPageSettings,
  });
}

export function useUpdateCoursesPageSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (coursesPage: CoursesPageSettings) =>
      coursesPageService.updateCoursesPageSettings(coursesPage),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: coursesPageKeys.settings });
      qc.invalidateQueries({ queryKey: coursesPageKeys.public });
      toast.success("تم حفظ إعدادات تصميم صفحة الكورسات");
    },
    onError: () => toast.error("تعذّر حفظ الإعدادات"),
  });
}
