"use client";

import { useMemo } from "react";
import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { educationalStagesService } from "./services";
import { instructorApi } from "@/features/instructors/api";
import { stagesKeys } from "./keys";
import type {
  EducationalStageInput,
  EducationalStageRecord,
  EducationalStagesSectionSettings,
  StageStats,
} from "./types";

type EducationalStageList = Awaited<ReturnType<typeof educationalStagesService.list>>;
type InstructorStageList = {
  data: Pick<EducationalStageRecord, "id" | "name" | "is_active">[];
  total: number;
};

export function usePublicStages() {
  return useQuery({
    queryKey: stagesKeys.public,
    queryFn: educationalStagesService.getPublicStages,
    staleTime: 30_000,
  });
}

export function useEducationalStagesSectionSettings() {
  return useQuery({
    queryKey: stagesKeys.settings,
    queryFn: educationalStagesService.getSectionSettings,
  });
}

export function useUpdateEducationalStagesSectionSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (section: EducationalStagesSectionSettings) =>
      educationalStagesService.updateSectionSettings(section),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: stagesKeys.settings });
      qc.invalidateQueries({ queryKey: stagesKeys.public });
      toast.success("تم حفظ إعدادات قسم المستويات التعليمية");
    },
    onError: () => toast.error("تعذّر حفظ إعدادات قسم المستويات التعليمية"),
  });
}

/** Real per-stage stats (courses + teachers counts). */
export function useStageStats(stageId: number) {
  return useQuery({
    queryKey: stagesKeys.stats(stageId),
    queryFn: () => educationalStagesService.getStageStats(stageId),
    enabled: Number.isFinite(stageId) && stageId > 0,
    staleTime: 120_000,
    gcTime: 10 * 60_000,
  });
}

/** Parallel stats for many stages; fetches only when `enabled` (section in view). */
export function useStageStatsQueries(stageIds: number[], enabled: boolean) {
  return useQueries({
    queries: stageIds.map((id) => ({
      queryKey: stagesKeys.stats(id),
      queryFn: () => educationalStagesService.getStageStats(id),
      enabled: enabled && Number.isFinite(id) && id > 0,
      staleTime: 120_000,
      gcTime: 10 * 60_000,
    })),
  });
}

/** Stats map + set of ids still loading (first fetch), from one batched request. */
export function useStageStatsState(
  stageIds: number[],
  enabled: boolean,
): { statsById: Map<number, StageStats>; loadingIds: Set<number> } {
  const { data, isLoading } = useQuery({
    queryKey: stagesKeys.statsAll,
    queryFn: educationalStagesService.getAllStageStats,
    enabled,
    staleTime: 120_000,
    gcTime: 10 * 60_000,
  });

  return useMemo(() => {
    const statsById = new Map<number, StageStats>();

    for (const item of data?.items ?? []) {
      statsById.set(item.id, {
        coursesCount: item.coursesCount,
        teachersCount: item.teachersCount,
      });
    }

    const loadingIds = new Set<number>();
    if (isLoading) {
      stageIds.forEach((id) => loadingIds.add(id));
    }

    return { statsById, loadingIds };
  }, [stageIds, data, isLoading]);
}

export function useEducationalStagesList(
  params?: { inactive?: boolean },
): UseQueryResult<EducationalStageList>;
export function useEducationalStagesList(
  params: { inactive?: boolean } | undefined,
  instructorToken: string | null | undefined,
): UseQueryResult<EducationalStageList | InstructorStageList>;
export function useEducationalStagesList(
  params?: { inactive?: boolean },
  instructorToken?: string | null,
): UseQueryResult<EducationalStageList | InstructorStageList> {
  return useQuery<EducationalStageList | InstructorStageList>({
    queryKey: [...stagesKeys.list, params ?? {}, instructorToken ? "instructor" : "tenant"],
    queryFn: async () => {
      if (!instructorToken) return educationalStagesService.list(params);
      // Instructor workspaces no longer expose stage lookups; the homepage
      // levels CMS is managed from the tenant dashboard instead.
      return { data: [], total: 0 };
    },
  });
}

export function useEducationalStage(id: number) {
  return useQuery({
    queryKey: stagesKeys.detail(id),
    queryFn: () => educationalStagesService.get(id),
    enabled: Number.isFinite(id) && id > 0,
  });
}

export function useCreateEducationalStage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: EducationalStageInput) =>
      educationalStagesService.create(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: stagesKeys.list });
      qc.invalidateQueries({ queryKey: stagesKeys.public });
      toast.success("تمت إضافة المستوى التعليمي بنجاح");
    },
    onError: () => toast.error("تعذّر إضافة المستوى التعليمي"),
  });
}

export function useUpdateEducationalStage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: Partial<EducationalStageInput> }) =>
      educationalStagesService.update(id, payload),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: stagesKeys.list });
      qc.invalidateQueries({ queryKey: stagesKeys.detail(vars.id) });
      qc.invalidateQueries({ queryKey: stagesKeys.public });
      toast.success("تم تحديث المستوى التعليمي بنجاح");
    },
    onError: () => toast.error("تعذّر تحديث المستوى التعليمي"),
  });
}

export function useDeleteEducationalStage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => educationalStagesService.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: stagesKeys.list });
      qc.invalidateQueries({ queryKey: stagesKeys.public });
      toast.success("تم حذف المستوى التعليمي");
    },
    onError: () => toast.error("تعذّر حذف المستوى التعليمي"),
  });
}

export function useReorderEducationalStages() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (orders: { id: number; sort_order: number }[]) =>
      educationalStagesService.reorder(orders),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: stagesKeys.list });
      qc.invalidateQueries({ queryKey: stagesKeys.public });
    },
    onError: () => toast.error("تعذّر إعادة ترتيب المستويات التعليمية"),
  });
}
