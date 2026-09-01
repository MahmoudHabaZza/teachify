"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { isInstructorMediaWorkspace, mediaLibraryService } from "../services";
import { MEDIA_QUERY_KEY } from "../constants";
import type { MediaAsset, MediaFilterParams } from "../types";

const PROCESSING_POLL_INTERVAL_MS = 15_000;

function shouldPollForProcessing(data: { data: MediaAsset[] } | undefined) {
  return (data?.data ?? []).some((asset) => asset.isProcessing);
}

function mediaQueryKey(...key: unknown[]) {
  return [MEDIA_QUERY_KEY, isInstructorMediaWorkspace() ? "instructor" : "tenant", ...key];
}}

export function useMediaAssets(params?: MediaFilterParams) {
  return useQuery({
    queryKey: mediaQueryKey("assets", "list", params),
    queryFn: () => mediaLibraryService.listAssets(params),
    refetchInterval: (query) =>
      shouldPollForProcessing(query.state.data) ? PROCESSING_POLL_INTERVAL_MS : false,
  });
}

export function useMediaAsset(id: number | null) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: mediaQueryKey("assets", "detail", id),
    queryFn: () => mediaLibraryService.getAsset(id!),
    enabled: !!id,
  });

  const assetFromCache = id
    ? queryClient
        .getQueriesData<{ data: MediaAsset[] }>({ queryKey: mediaQueryKey("assets", "list") })
        .flatMap(([, d]) => d?.data ?? [])
        .find((a) => a.id === id) ?? null
    : null;

  return {
    ...query,
    data: query.data ?? assetFromCache,
  };
}

export function useFolderTree() {
  return useQuery({
    queryKey: mediaQueryKey("folders", "tree"),
    queryFn: () => mediaLibraryService.getFolderTree(),
  });
}

export function useFolders(parentId?: number | null) {
  return useQuery({
    queryKey: mediaQueryKey("folders", "list", parentId),
    queryFn: () => mediaLibraryService.getFolders(parentId),
  });
}

export function useFolderBreadcrumbs(folderId: number | null) {
  return useQuery({
    queryKey: mediaQueryKey("folders", "breadcrumbs", folderId),
    queryFn: () => mediaLibraryService.getFolderBreadcrumbs(folderId!),
    enabled: !!folderId,
  });
}

export function useMediaMetrics(library?: "videos" | "media") {
  return useQuery({
    queryKey: mediaQueryKey("metrics", library ?? "all"),
    queryFn: () => mediaLibraryService.getMetrics(library),
  });
}

export function useMediaStorage() {
  return useQuery({
    queryKey: mediaQueryKey("storage"),
    queryFn: () => mediaLibraryService.getStorage(),
  });
}

export function useRecentAssets(limit?: number, library?: "videos" | "media") {
  return useQuery({
    queryKey: mediaQueryKey("recent", library ?? "all", limit),
    queryFn: () => mediaLibraryService.getRecent(library, limit),
  });
}

function invalidateAll(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: mediaQueryKey() });
}

export function useCreateFolder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ name, parentId }: { name: string; parentId?: number | null }) =>
      mediaLibraryService.createFolder(name, parentId),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useRenameFolder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: number; name: string }) =>
      mediaLibraryService.renameFolder(id, name),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useDeleteFolder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => mediaLibraryService.deleteFolder(id),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useMoveFolder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, parentId }: { id: number; parentId: number | null }) =>
      mediaLibraryService.moveFolder(id, parentId),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useDeleteAsset() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => mediaLibraryService.deleteAsset(id),
    onSuccess: () => invalidateAll(qc),
    onError: (error: Error) => {
      toast.error("Failed to delete asset", {
        description: error.message || "The asset could not be removed from the CDN. The local record was preserved.",
      });
    },
  });
}

export function useRestoreAsset() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => mediaLibraryService.restoreAsset(id),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useDuplicateAsset() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => mediaLibraryService.duplicateAsset(id),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useRenameAsset() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, title }: { id: number; title: string }) =>
      mediaLibraryService.renameAsset(id, title),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useMoveAsset() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, folderId }: { id: number; folderId: number | null }) =>
      mediaLibraryService.moveAsset(id, folderId),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useToggleFavorite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => mediaLibraryService.toggleFavorite(id),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useTogglePin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => mediaLibraryService.togglePin(id),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useArchiveAsset() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => mediaLibraryService.archiveAsset(id),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useBulkDelete() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: number[]) => mediaLibraryService.bulkDelete(ids),
    onSuccess: () => invalidateAll(qc),
    onError: (error: Error) => {
      toast.error("Bulk delete failed", {
        description: error.message || "Some assets could not be removed from the CDN.",
      });
    },
  });
}

export function useBulkRestore() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: number[]) => mediaLibraryService.bulkRestore(ids),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useBulkMove() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ ids, folderId }: { ids: number[]; folderId: number | null }) =>
      mediaLibraryService.bulkMove(ids, folderId),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useBulkTag() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ ids, tags }: { ids: number[]; tags: string[] }) =>
      mediaLibraryService.bulkTag(ids, tags),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useCreateUploadIntent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Parameters<typeof mediaLibraryService.createUploadIntent>[0]) =>
      mediaLibraryService.createUploadIntent(payload),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useConfirmUpload() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      sessionId,
      payload,
    }: {
      sessionId: number;
      payload?: Parameters<typeof mediaLibraryService.confirmUpload>[1];
    }) => mediaLibraryService.confirmUpload(sessionId, payload),
    onSuccess: () => invalidateAll(qc),
  });
}

export function useUpdateAsset() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<MediaAsset> }) =>
      mediaLibraryService.updateAsset(id, data),
    onSuccess: () => invalidateAll(qc),
  });
}
