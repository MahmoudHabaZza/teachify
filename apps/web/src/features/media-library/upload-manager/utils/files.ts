import { looksLikeVideo } from "../../constants";
import type { MediaLibrary, MediaType } from "../../types";
import type { UploadItem, UploadWarning } from "../types";

let idCounter = 0;

export function generateUploadId(): string {
  idCounter += 1;
  return `up_${Date.now().toString(36)}_${idCounter.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function getFileCategory(mime: string, name: string): MediaType {
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("audio/")) return "audio";
  if (mime === "application/pdf") return "pdf";
  if (mime.includes("zip") || mime.includes("compressed") || /\.(zip|rar|7z|tar|gz)$/i.test(name)) return "zip";
  if (mime.includes("presentation") || /\.(ppt|pptx|key)$/i.test(name)) return "presentation";
  if (mime.includes("spreadsheet") || /\.(xls|xlsx|csv)$/i.test(name)) return "spreadsheet";
  if (mime.startsWith("text/") || mime.includes("document") || /\.(doc|docx|txt|rtf|md)$/i.test(name)) return "document";
  return "file";
}

const PREVIEWABLE_TYPES = ["image", "video", "audio"];

export function createFilePreview(file: File): string | null {
  const category = getFileCategory(file.type, file.name);
  if (!PREVIEWABLE_TYPES.includes(category)) return null;
  try {
    return URL.createObjectURL(file);
  } catch {
    return null;
  }
}

export function revokeFilePreview(url: string | null): void {
  if (url) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }
}

export function buildUploadWarnings(_file: File): UploadWarning | null {
  // Large files are a supported, first-class case for this uploader (chunked +
  // resumable transport), so we no longer surface a persistent "large file"
  // warning that stays pinned to the row for the whole upload. Size alone is
  // not an error condition.
  return null;
}

/** Keep each library physically isolated at the point files enter the client. */
export function filterFilesForLibrary(files: File[], library: MediaLibrary): File[] {
  return files.filter((file) => {
    const isVideo = looksLikeVideo(file.type, file.name);
    return library === "videos" ? isVideo : !isVideo;
  });
}

export function buildUploadItem(
  file: File,
  folderId: number | null,
  library: MediaLibrary,
  nameOverride?: string,
): UploadItem {
  const effectiveName = (nameOverride ?? "").trim() || file.name;
  // Wrapping the file in a renamed File keeps both the displayed name and the
  // underlying blob name in sync (the direct-upload path sends the File as-is),
  // so the chosen name reaches the backend for every transport. Browsers wrap
  // the bytes without copying them, so this is cheap even for large files.
  const effectiveFile =
    effectiveName !== file.name
      ? new File([file], effectiveName, { type: file.type || "application/octet-stream" })
      : file;
  return {
    id: generateUploadId(),
    file: effectiveFile,
    preview: createFilePreview(effectiveFile),
    filename: effectiveName,
    size: effectiveFile.size,
    mime: effectiveFile.type || "application/octet-stream",
    category: getFileCategory(effectiveFile.type, effectiveFile.name),
    library,
    progress: 0,
    speed: 0,
    eta: null,
    status: "queued",
    retryCount: 0,
    chunkCount: 1,
    uploadedChunks: 0,
    chunkSize: 0,
    resumable: false,
    recovered: false,
    fileHash: null,
    checksumVerified: false,
    error: null,
    warning: buildUploadWarnings(file),
    retryAt: null,
    createdAt: Date.now(),
    startedAt: null,
    finishedAt: null,
    assetId: null,
    cdnUrl: null,
    folderId,
  };
}

/** Flatten a FileList / DataTransferItemList / nested folder tree into File[]. */
export function extractFilesFromDataTransfer(dataTransfer: DataTransfer): File[] {
  const files: File[] = [];
  if (dataTransfer.files && dataTransfer.files.length > 0) {
    for (const file of Array.from(dataTransfer.files)) {
      files.push(file);
    }
  }
  return files;
}

/** Pull files out of a clipboard paste event (images, screenshots, files). */
export function extractFilesFromClipboard(clipboardData: DataTransfer): File[] {
  const files: File[] = [];
  if (!clipboardData) return files;
  const items = clipboardData.items;
  if (items) {
    for (const item of Array.from(items)) {
      if (item.kind === "file") {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
  }
  if (files.length === 0 && clipboardData.files) {
    for (const file of Array.from(clipboardData.files)) {
      files.push(file);
    }
  }
  return files;
}

export function hasFilesInDataTransfer(dataTransfer: DataTransfer | null): boolean {
  if (!dataTransfer) return false;
  if (dataTransfer.files && dataTransfer.files.length > 0) return true;
  const items = dataTransfer.items;
  if (items) {
    for (const item of Array.from(items)) {
      if (item.kind === "file") return true;
    }
  }
  return false;
}
