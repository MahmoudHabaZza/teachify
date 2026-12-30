import { toast } from "sonner";
import { mediaLibraryService, mediaUploadHeaders, resolveMediaUploadUrl } from "../../services";
import { useUploadManagerStore } from "../store";
import { uploadGuard } from "./uploadGuard";
import { hashPool } from "./hashPool";
import { networkMonitor } from "./networkMonitor";
import {
  isSessionCancelledError,
  isSessionGoneError,
  responseSaysSessionCancelled,
  responseSaysSessionGone,
} from "./uploadSessionErrors";
import { sessionStore } from "../persistence/sessionStore";
import { buildUploadItem } from "../utils/files";
import {
  UPLOAD_MAX_RETRIES,
  UPLOAD_CONCURRENCY,
  UPLOAD_RETRY_BASE_DELAY,
  UPLOAD_RETRY_MAX_DELAY,
  UPLOAD_SPEED_SMOOTHING,
  UPLOAD_SLOW_THRESHOLD,
  UPLOAD_ETA_SHOW_MAX_SECONDS,
  UPLOAD_PERMISSION,
  UPLOAD_SESSION_TTL,
  UPLOAD_SESSION_RESTART_MAX,
  UPLOAD_SYNC_TAG,
  CHUNK_MAX_RETRIES,
  CHUNK_PARALLEL_DEFAULT,
  CHUNK_IDLE_TIMEOUT_MS,
} from "../constants";
import { buildChunks, contentRange, selectChunkSize, shouldChunk, sliceChunk } from "../utils/chunking";
import {
  boundEta,
  currentUploadedBytes,
  foldCompletedBytes,
  progressPercent,
  setInFlight,
} from "./progressAccounting";
import type {
  NetworkStatus,
  PersistedUploadRecord,
  UploadChunk,
  UploadError,
  UploadErrorType,
  UploadItem,
  UploadSession,
  UploadSource,
  UploadStatus,
} from "../types";
import { libraryForType } from "../../constants";
import type { MediaLibrary, MediaType, UploadIntent } from "../../types";

interface ActiveXhr {
  xhr: XMLHttpRequest;
  abortReason: "pause" | "cancel" | null;
  loaded: number;
  total: number;
  /** Last observed uploaded byte offset, for the idle watchdog. */
  lastProgressAt: number;
}

interface SpeedSample {
  bytes: number;
  timestamp: number;
}

interface ItemRuntime {
  sessionId: string;
  uploadId: string;
  blob: Blob;
  session: UploadSession;
  chunks: UploadChunk[];
  /** Aggregated in-flight bytes for active chunks (progress). */
  chunkLoaded: Map<number, number>;
  items: Map<string, ActiveXhr>;
  retryTimers: Map<string, ReturnType<typeof setTimeout>>;
  /** Rolling window of speed samples for real throughput calculation. */
  speedSamples: SpeedSample[];
  /** Epoch ms when this item's upload actually started. */
  uploadStartedAt: number | null;
  /** Last known total uploaded bytes (for delta calculation). */
  lastUploadedBytes: number;
  /**
   * Monotonic count of fully-uploaded bytes for this item. Only ever grows
   * (reconciled against completed chunks), so retries/recovery can never make
   * the reported progress move backward.
   */
  uploadedBytes: number;
  /** AbortController for the finalize request, so cancellation works during processing. */
  finalizeAbort: AbortController | null;
  /** How many dead backend sessions we already replaced for this item. */
  sessionRestarts: number;
}

function statusOf(id: string): UploadStatus | undefined {
  return useUploadManagerStore.getState().items[id]?.status;
}

class UploadExecutorError extends Error {
  constructor(
    public kind:
      | "network"
      | "timeout"
      | "server"
      | "abort"
      | "offline"
      | "checksum"
      | "session"
      | "cancelled"
      | "unknown",
    public status?: number,
    message?: string,
  ) {
    super(message ?? kind);
    this.name = "UploadExecutorError";
  }
}

function mapTypeToApi(category: MediaType): string {
  switch (category) {
    case "video":
      return "video";
    case "image":
      return "image";
    case "audio":
      return "audio";
    case "pdf":
      return "pdf";
    default:
      return "file";
  }
}

function buildErrorMessage(type: UploadErrorType, status?: number): string {
  switch (type) {
    case "network":
      return "تعذر الاتصال بالخادم أثناء الرفع";
    case "offline":
      return "لا يوجد اتصال بالإنترنت — تم الإيقاف مؤقتاً";
    case "timeout":
      return "انتهت مهلة الاتصال أثناء الرفع";
    case "server":
      return `خطأ من الخادم${status ? ` (${status})` : ""}`;
    case "quota":
      return "مساحة التخزين غير كافية";
    case "permission":
      return "غير مصرح لك برفع الملفات";
    case "validation":
      return "الملف غير صالح";
    case "checksum":
      return "فشل التحقق من سلامة الملف (SHA-256)";
    case "session":
      return "انتهت جلسة الرفع — سيتم تجديدها تلقائياً";
    case "cancelled":
      return "تم إلغاء الرفع";
    default:
      return "حدث خطأ غير متوقع أثناء الرفع";
  }
}

function getResponseHeader(xhr: XMLHttpRequest, name: string): string | null {
  try {
    return xhr.getResponseHeader?.(name) ?? null;
  } catch {
    return null;
  }
}

/** Read the sliding expiry echoed by a successful chunk PUT, when present. */
function readExpiresAt(xhr: XMLHttpRequest): number | null {
  if (typeof xhr.responseText !== "string" || xhr.responseText.length === 0) return null;
  try {
    const parsed = JSON.parse(xhr.responseText) as { data?: { expires_at?: string } };
    const raw = parsed?.data?.expires_at;
    if (!raw) return null;
    const ms = Date.parse(raw);
    return Number.isFinite(ms) ? ms : null;
  } catch {
    return null;
  }
}

export interface EnqueueOptions {
  folderId?: number | null;
  canUpload?: boolean;
  library?: MediaLibrary;
  source?: UploadSource;
  /** Chosen display names, parallel to `files`. Falls back to the file name. */
  names?: string[];
}

/**
 * Production-grade chunk upload engine. Reuses the existing media library +
 * Bunny services (createUploadIntent / confirmUpload / uploadFileDirect) and
 * the front-end UploadGuard for quota + validation. Extends the previous
 * single-shot executor with:
 *
 *  - chunked + parallel uploads with adaptive chunk size & concurrency
 *  - pause / resume / retry of individual chunks (exponential backoff)
 *  - SHA-256 integrity (per-chunk + whole-file) computed in Web Workers
 *  - IndexedDB persistence + full session recovery (refresh / crash / close)
 *  - offline detection with automatic pause/resume
 *  - background sync registration when available
 *
 * The public surface is intentionally unchanged so the UI keeps working.
 */
class UploadEngine {
  private runtimes = new Map<string, ItemRuntime>();
  private activeCount = 0;
  private invalidators: Array<() => void> = [];
  private recoveryRan = false;
  private tabId = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  private channel: BroadcastChannel | null = null;

  constructor() {
    if (typeof BroadcastChannel !== "undefined") {
      this.channel = new BroadcastChannel("upload-engine-sync");
      this.channel.onmessage = (e) => {
        if (e.data?.type === "upload-completed" || e.data?.type === "upload-failed") {
          // Another tab finished an upload — invalidate media queries to pick it up.
          this.emitSettled();
        }
      };
    }
  }

  /** Broadcast to other tabs that an upload completed or failed. */
  private broadcast(event: "upload-completed" | "upload-failed" | "upload-cancelled"): void {
    try {
      this.channel?.postMessage({ type: event, tabId: this.tabId });
    } catch {
      // ignore
    }
  }

  registerInvalidator(fn: () => void): () => void {
    this.invalidators.push(fn);
    return () => {
      this.invalidators = this.invalidators.filter((f) => f !== fn);
    };
  }

  private emitSettled(): void {
    for (const fn of this.invalidators) {
      try {
        fn();
      } catch {
        // ignore invalidator errors
      }
    }
  }

  private setItem(id: string, patch: Partial<UploadItem>): void {
    useUploadManagerStore.getState().patchItem(id, patch);
  }

  private patchSession(session: UploadSession): void {
    const now = Date.now();
    session.updatedAt = now;
    // Keep the local TTL in step with the backend's sliding 24h window. A
    // multi-hour upload that is still progressing must stay recoverable after
    // a refresh, not be pruned from IndexedDB at a fixed time from its start.
    if (session.status !== "completed" && session.expiresAt <= now) {
      session.expiresAt = now + UPLOAD_SESSION_TTL;
    }
    const runtime = this.runtimes.get(session.sessionId);
    sessionStore.saveSession(session, runtime?.chunks ?? [], runtime?.blob ?? new Blob()).catch(() => {});
  }

  private getNetwork(): NetworkStatus {
    return networkMonitor.getStatus();
  }

  async enqueue(files: File[], options: EnqueueOptions = {}): Promise<void> {
    const folderId = options.folderId ?? null;
    const canUpload = options.canUpload ?? true;
    const library = options.library ?? useUploadManagerStore.getState().activeLibrary;
    useUploadManagerStore.getState().setActiveLibrary(library);

    if (!canUpload) {
      toast.error("غير مصرح لك برفع الملفات", { description: "تحقق من صلاحياتك في هذه المؤسسة" });
      return;
    }

    if (files.length === 0) return;

    const wallet = await uploadGuard.checkWalletBalance();
    if (!wallet.ok && wallet.error) {
      uploadGuard.invalidateBalance();
      toast.error("تم رفض الرفع لعدم توفر الرصيد", { description: wallet.error.message });
      return;
    }

    let storageRemaining = Number.POSITIVE_INFINITY;
    try {
      const storage = await uploadGuard.getStorage();
      storageRemaining = storage.remaining;
    } catch {
      // proceed; backend guard will reject if over quota
    }

    const built: UploadItem[] = [];
    let rejectedCount = 0;

    for (let i = 0; i < files.length; i += 1) {
      const file = files[i]!;
      const name = options.names?.[i]?.trim() || file.name;
      const item = buildUploadItem(file, folderId, library, name);

      // Validate the renamed File, not the original: a teacher can change the
      // extension in the prepare dialog, and that is the name the backend sees.
      const validation = uploadGuard.validateFile(item.file, library);
      if (!validation.ok && validation.error) {
        item.status = "failed";
        item.error = validation.error;
        item.finishedAt = Date.now();
        rejectedCount += 1;
        built.push(item);
        continue;
      }

      if (file.size > storageRemaining) {
        item.status = "failed";
        item.error = {
          type: "quota",
          message: "مساحة التخزين المتبقية لا تكفي لهذا الملف",
          retryable: false,
        };
        item.finishedAt = Date.now();
        rejectedCount += 1;
        built.push(item);
        continue;
      }

      built.push(item);
    }

    useUploadManagerStore.getState().enqueue(built);

    if (rejectedCount > 0) {
      toast.warning(
        `تم رفض ${rejectedCount} من ${files.length} ملف`,
        { description: "تحقق من الحجم أو النوع أو مساحة التخزين" },
      );
    }

    // Only items that passed validation are queued in the store, but we must
    // start engines for the chunked ones. The store marks all `queued`.
    for (const item of built) {
      if (item.status === "queued") {
        this.primeRuntime(item);
      }
    }
    this.processQueue();
  }

  /** Create (or reuse) the runtime + persisted session for an upload item. */
  private primeRuntime(item: UploadItem): void {
    const existing = this.runtimes.get(item.id);
    if (existing) return;

    const chunkSize = selectChunkSize(item.size);
    const resumable = shouldChunk(item.size);
    const chunks = buildChunks(item.id, item.size, chunkSize);

    const now = Date.now();
    const session: UploadSession = {
      sessionId: item.id,
      uploadId: item.id,
      remoteSessionId: null,
      uploadUrl: null,
      uploadMethod: "PUT",
      headers: {},
      filename: item.filename,
      mime: item.mime,
      size: item.size,
      category: item.category,
      library: item.library,
      folderId: item.folderId,
      chunkSize,
      totalChunks: chunks.length,
      completedChunks: 0,
      failedChunks: 0,
      currentChunk: 0,
      fileHash: null,
      status: "active",
      startedAt: now,
      updatedAt: now,
      expiresAt: now + UPLOAD_SESSION_TTL,
    };

    const runtime: ItemRuntime = {
      sessionId: item.id,
      uploadId: item.id,
      blob: item.file,
      session,
      chunks,
      chunkLoaded: new Map(),
      items: new Map(),
      retryTimers: new Map(),
      speedSamples: [],
      uploadStartedAt: null,
      lastUploadedBytes: 0,
      uploadedBytes: 0,
      finalizeAbort: null,
      sessionRestarts: 0,
    };
    this.runtimes.set(item.id, runtime);

    // Persist immediately so a refresh right away is recoverable.
    sessionStore.saveSession(session, runtime.chunks, runtime.blob).catch(() => {});

    this.setItem(item.id, {
      chunkSize,
      resumable,
      chunkCount: chunks.length,
      uploadedChunks: 0,
      recovered: false,
      fileHash: null,
      checksumVerified: false,
    });
  }

  private processQueue(): void {
    if (this.runtimes.size === 0) return;
    const state = useUploadManagerStore.getState();
    for (const id of state.order) {
      if (this.activeCount >= UPLOAD_CONCURRENCY) break;
      const item = state.items[id];
      if (!item) continue;
      if (item.status !== "queued") continue;
      if (!this.runtimes.has(id)) continue;
      this.activeCount += 1;
      void this.run(id).finally(() => {
        this.activeCount -= 1;
        this.processQueue();
      });
    }
  }

  private async run(id: string): Promise<void> {
    const runtime = this.runtimes.get(id);
    if (!runtime) return;
    const library = runtime.session.library ?? libraryForType(runtime.session.category);
    const uploadService = library === "videos" ? "stream" : "storage";
    runtime.session.library = library;
    const net = this.getNetwork();
    if (!net.online) {
      this.setItem(id, { status: "paused", speed: 0, eta: null });
      this.patchSession(runtime.session);
      return;
    }

    // Preserve already-uploaded progress when re-running (retry/recovery). The
    // progress is derived from the runtime's monotonic byte accumulator so it
    // can never go backward even after a transient failure.
    this.trackCompletedBytes(runtime);
    const priorProgress = Math.min(
      100,
      (runtime.uploadedBytes / (runtime.session.size || 1)) * 100,
    );

    this.setItem(id, {
      status: "preparing",
      startedAt: runtime.session.startedAt > 0 ? runtime.session.startedAt : Date.now(),
      progress: priorProgress,
      speed: 0,
      eta: null,
      error: null,
      recovered: runtime.session.fileHash !== null,
    });

    try {
      // Reuse a live backend session (refresh/crash recovery or a retry) so only
      // the chunks the server is still missing are re-uploaded. If that session
      // expired or was reclaimed by GC, replace it transparently instead of
      // retrying a dead session until the item fails halfway.
      const intent = await this.ensureRemoteSession(id, runtime);

      if (intent.uploadUrl) {
        await this.uploadChunks(id, runtime);

        // Check if the item was paused/cancelled during chunk upload (e.g. offline).
        const currentStatus = statusOf(id);
        if (currentStatus === "paused" || currentStatus === "cancelled") return;

        this.setItem(id, { status: "processing" });

        // Use an AbortController so cancel() can abort the finalize request.
        const abort = new AbortController();
        runtime.finalizeAbort = abort;

        try {
          const res = await mediaLibraryService.finalizeResumable(intent.sessionId, {
            size_bytes: runtime.session.size,
            file_hash: runtime.session.fileHash ?? undefined,
          }, { signal: abort.signal });
          this.completeItem(id, runtime, res.asset?.id ?? null, res.asset?.cdnUrl ?? null);
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") {
            return; // cancelled during processing — already cleaned up
          }
          if (isSessionCancelledError(err)) {
            throw new UploadExecutorError("cancelled", 410);
          }
          if (isSessionGoneError(err)) {
            // All chunks were delivered but the session died before finalize.
            // Restart it and re-upload rather than reporting a false failure.
            throw new UploadExecutorError("session", 410);
          }
          throw err;
        } finally {
          runtime.finalizeAbort = null;
        }
      } else {
        const res = await mediaLibraryService.uploadFileDirect(
          runtime.blob as File,
          undefined,
          uploadService,
          library,
        );
        this.completeItem(id, runtime, res.asset?.id ?? null, res.cdnUrl ?? res.asset?.cdnUrl ?? null);
      }
    } catch (err) {
      this.handleError(id, err as UploadExecutorError);
    }
  }

  /** Open a fresh backend upload session for this file. */
  private createIntent(runtime: ItemRuntime): Promise<UploadIntent> {
    const session = runtime.session;
    const library = session.library ?? libraryForType(session.category);

    return mediaLibraryService.createResumableIntent({
      library,
      type: mapTypeToApi(session.category),
      original_filename: session.filename,
      mime_type: session.mime,
      size_bytes: session.size,
      folder_id: session.folderId ?? undefined,
      upload_id: session.uploadId,
      total_chunks: session.totalChunks,
      service: library === "videos" ? "stream" : "storage",
    });
  }

  /**
   * Resolve the backend session before sending any chunk:
   *  - no session yet        -> create one
   *  - live session          -> reconcile its bitmap and renew its TTL
   *  - expired/purged session-> create a new one and re-send the missing chunks
   */
  private async ensureRemoteSession(id: string, runtime: ItemRuntime): Promise<UploadIntent> {
    const session = runtime.session;

    if (session.remoteSessionId == null) {
      const intent = await this.createIntent(runtime);
      this.applyIntent(id, runtime, intent);
      return intent;
    }

    const remoteId = session.remoteSessionId;
    try {
      const status = await mediaLibraryService.resumeResumable(remoteId);
      // The server's chunk rows are authoritative after a refresh/crash.
      this.reconcileChunkBitmap(id, runtime, status.completedChunks ?? []);
      if (status.expiresAt) {
        const parsed = Date.parse(status.expiresAt);
        if (Number.isFinite(parsed)) session.expiresAt = parsed;
      }
      const intent: UploadIntent = {
        sessionId: remoteId,
        uploadUrl: `media-library/upload/resumable/${remoteId}/chunk`,
        uploadMethod: session.uploadMethod || "PUT",
        headers: session.headers ?? {},
        expiresAt: status.expiresAt ?? null,
      };
      this.applyIntent(id, runtime, intent);
      return intent;
    } catch (err) {
      if (isSessionCancelledError(err)) {
        throw new UploadExecutorError("cancelled", 410);
      }
      if (!isSessionGoneError(err)) {
        // Transient failure (offline, 5xx): keep local progress and let the
        // chunks themselves renew/revalidate the session when they are sent.
        const intent: UploadIntent = {
          sessionId: remoteId,
          uploadUrl: `media-library/upload/resumable/${remoteId}/chunk`,
          uploadMethod: session.uploadMethod || "PUT",
          headers: session.headers ?? {},
          expiresAt: session.expiresAt ? new Date(session.expiresAt).toISOString() : null,
        };
        this.applyIntent(id, runtime, intent);
        return intent;
      }

      // Session expired or its chunks were GC'd: nothing can be resumed from
      // it. Start over on the server while keeping the already hashed blobs.
      const intent = await this.restartRemoteSession(id, runtime);
      this.applyIntent(id, runtime, intent);
      return intent;
    }
  }

  /** Replace a dead backend session and reset only its server-side progress. */
  private async restartRemoteSession(id: string, runtime: ItemRuntime): Promise<UploadIntent> {
    const session = runtime.session;
    session.remoteSessionId = null;
    session.uploadUrl = null;
    session.headers = {};
    session.status = "active";
    session.completedChunks = 0;
    session.failedChunks = 0;
    session.currentChunk = 0;
    runtime.sessionRestarts += 1;

    for (const chunk of runtime.chunks) {
      // Keep the hash: the bytes did not change, only their server destination.
      chunk.status = "pending";
      chunk.retryCount = 0;
      chunk.uploadedAt = null;
    }

    runtime.chunkLoaded.clear();
    runtime.uploadedBytes = 0;
    runtime.lastUploadedBytes = 0;
    runtime.speedSamples = [];
    runtime.uploadStartedAt = null;

    this.patchSession(session);
    this.setItem(id, {
      progress: 0,
      uploadedChunks: 0,
      speed: 0,
      eta: null,
      error: null,
      warning: session.size > 5 * 1024 * 1024
        ? { type: "large", message: "ملف كبير الحجم" }
        : null,
    });
    toast.info("تم تجديد جلسة الرفع", {
      description: "انتهت الجلسة السابقة على الخادم — سيُكمل الرفع تلقائياً من البداية بأجزاء أكبر.",
    });

    return this.createIntent(runtime);
  }

  /** Trust the backend bitmap over local optimistic state after recovery. */
  private reconcileChunkBitmap(id: string, runtime: ItemRuntime, completed: number[]): void {
    const confirmed = new Set(completed);
    for (const chunk of runtime.chunks) {
      if (confirmed.has(chunk.index)) {
        chunk.status = "uploaded";
        chunk.uploadedAt = chunk.uploadedAt ?? Date.now();
      } else if (chunk.status === "uploaded") {
        // Locally marked complete but the server never stored it.
        chunk.status = "pending";
        chunk.retryCount = 0;
        chunk.uploadedAt = null;
      }
    }

    runtime.chunkLoaded.clear();
    this.trackCompletedBytes(runtime);
    runtime.lastUploadedBytes = runtime.uploadedBytes;

    const session = runtime.session;
    session.completedChunks = runtime.chunks.filter((c) => c.status === "uploaded").length;
    session.failedChunks = 0;
    session.currentChunk =
      runtime.chunks.find((c) => c.status !== "uploaded")?.index ?? session.totalChunks;
    this.patchSession(session);
    this.setItem(id, { uploadedChunks: session.completedChunks });
  }

  private applyIntent(id: string, runtime: ItemRuntime, intent: UploadIntent): void {
    const session = runtime.session;
    session.remoteSessionId = intent.sessionId;
    session.uploadUrl = intent.uploadUrl;
    session.uploadMethod = intent.uploadMethod || "PUT";
    session.headers = intent.headers ?? {};
    if (intent.expiresAt) {
      const parsed = Date.parse(intent.expiresAt);
      if (Number.isFinite(parsed)) session.expiresAt = parsed;
    }
    this.patchSession(session);
    this.setItem(id, { uploadedChunks: session.completedChunks });
  }

  /** Stop local uploads and remove the persisted session so recovery cannot resurrect it. */
  private abortRuntime(id: string, runtime: ItemRuntime | undefined): void {
    if (runtime) {
      for (const handle of runtime.items.values()) {
        handle.abortReason = "cancel";
        handle.xhr.abort();
      }
      for (const timer of runtime.retryTimers.values()) clearTimeout(timer);
      runtime.retryTimers.clear();
      if (runtime.finalizeAbort) {
        runtime.finalizeAbort.abort();
        runtime.finalizeAbort = null;
      }
    }
    sessionStore.remove(id).catch(() => {});
    this.runtimes.delete(id);
  }

  /** The server confirmed cancellation/deletion: never restart this upload. */
  private markServerCancelled(id: string, runtime: ItemRuntime | undefined): void {
    this.abortRuntime(id, runtime);
    useUploadManagerStore.getState().cancelItem(id);
    this.emitSettled();
    this.broadcast("upload-cancelled");
    toast.info("تم حذف الملف وإلغاء الرفع نهائياً");
  }

  private completeItem(id: string, runtime: ItemRuntime, assetId: number | null, cdnUrl: string | null): void {
    const session = runtime.session;
    session.status = "completed";
    session.completedChunks = session.totalChunks;
    this.patchSession(session);
    sessionStore.remove(id).catch(() => {});
    this.runtimes.delete(id);

    this.setItem(id, {
      status: "completed",
      progress: 100,
      uploadedChunks: session.totalChunks,
      speed: 0,
      eta: null,
      finishedAt: Date.now(),
      assetId,
      cdnUrl,
      checksumVerified: session.fileHash !== null,
    });
    uploadGuard.invalidateStorage();
    uploadGuard.invalidateBalance();
    this.emitSettled();
    this.registerBackgroundSync();
    this.broadcast("upload-completed");
  }

  private async uploadChunks(id: string, runtime: ItemRuntime): Promise<void> {
    const session = runtime.session;
    const pending = runtime.chunks.filter(
      (c) => c.status === "pending" || c.status === "failed",
    );

    if (pending.length === 0) {
      // Already fully uploaded (recovered mid-way) — verify and continue.
      await this.verifyFile(id, runtime);
      return;
    }

    session.status = "active";
    this.setItem(id, { status: "uploading" });

    let concurrency = this.getNetwork().concurrency || CHUNK_PARALLEL_DEFAULT;

    // Process in waves sized by the (adaptive) concurrency budget.
    let cursor = 0;
    while (cursor < pending.length && statusOf(id) !== "paused" && statusOf(id) !== "cancelled") {
      // Re-evaluate concurrency each wave (network may have changed).
      concurrency = this.getNetwork().concurrency || CHUNK_PARALLEL_DEFAULT;

      const wave = pending.slice(cursor, cursor + concurrency);
      const tasks = wave.map((chunk) => this.uploadOneChunk(id, runtime, chunk));
      const results = await Promise.allSettled(tasks);

      const failed = results.some((r) => r.status === "rejected");
      if (failed) {
        const err = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
        if (err && err.reason instanceof UploadExecutorError && err.reason.kind === "abort") {
          return; // paused/cancelled — stop the loop
        }
        throw err?.reason ?? new UploadExecutorError("unknown");
      }
      cursor += wave.length;
    }

    if (statusOf(id) === "paused" || statusOf(id) === "cancelled") return;

    await this.verifyFile(id, runtime);
  }

  private async uploadOneChunk(id: string, runtime: ItemRuntime, chunk: UploadChunk): Promise<void> {
    if (statusOf(id) === "paused" || statusOf(id) === "cancelled") {
      throw new UploadExecutorError("abort");
    }

    // Hash the chunk off-thread (skip if already hashed from a prior attempt).
    if (!chunk.hash) {
      this.setItem(id, { status: "uploading" });
      this.updateChunk(runtime, chunk, { status: "hashing" });
      const blob = sliceChunk(runtime.blob, chunk);
      const hash = await hashPool.hash(blob);
      chunk.hash = hash;
      this.updateChunk(runtime, chunk, { hash });
    }

    let attempt = chunk.retryCount;
    while (attempt <= CHUNK_MAX_RETRIES) {
      if (statusOf(id) === "paused" || statusOf(id) === "cancelled") {
        throw new UploadExecutorError("abort");
      }
      try {
        this.updateChunk(runtime, chunk, { status: "uploading" });
        await this.xhrUploadChunk(id, runtime, chunk);
        chunk.status = "uploaded";
        chunk.uploadedAt = Date.now();
        this.updateChunk(runtime, chunk, {
          status: "uploaded",
          uploadedAt: chunk.uploadedAt,
          retryCount: chunk.retryCount,
        });
        // Fold the completed chunk into the monotonic byte accumulator and drop
        // its in-flight entry so it is not double-counted.
        runtime.chunkLoaded.delete(chunk.index);
        this.updateProgress(id, runtime);
        return;
      } catch (err) {
        const execErr = err as UploadExecutorError;
        if (execErr.kind === "abort") throw execErr;
        if (execErr.kind === "offline") {
          // Stop everything; the engine will pause the item.
          throw execErr;
        }
        if (execErr.kind === "session") {
          // Retrying a dead session can never succeed. Let handleError replace
          // the whole session instead of burning the per-chunk retry budget.
          throw execErr;
        }
        attempt += 1;
        chunk.retryCount = attempt;
        this.updateChunk(runtime, chunk, { status: "failed", retryCount: attempt });
        if (attempt > CHUNK_MAX_RETRIES) {
          throw new UploadExecutorError(execErr.kind === "server" ? "server" : "network");
        }
        const delay = Math.min(UPLOAD_RETRY_MAX_DELAY, UPLOAD_RETRY_BASE_DELAY * Math.pow(2, attempt - 1));
        await this.sleep(delay);
      }
    }
    throw new UploadExecutorError("network");
  }

  private xhrUploadChunk(id: string, runtime: ItemRuntime, chunk: UploadChunk): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      if (!networkMonitor.isOnline()) {
        reject(new UploadExecutorError("offline"));
        return;
      }

      const session = runtime.session;
      const rawUrl = session.uploadUrl;
      if (!rawUrl) {
        reject(new UploadExecutorError("server", 0, "No upload URL"));
        return;
      }

      // Raw XHR bypasses the axios wrapper, so resolve the tenant/instructor
      // prefix explicitly. Absolute urls (e.g. a direct CDN target) are verbatim.
      const url = resolveMediaUploadUrl(rawUrl);

      const blob = sliceChunk(runtime.blob, chunk);
      const xhr = new XMLHttpRequest();
      const handle: ActiveXhr = { xhr, abortReason: null, loaded: 0, total: chunk.size, lastProgressAt: 0 };
      runtime.items.set(chunk.chunkId, handle);

      // Distinguish an idle-stall abort (retryable, like a timeout) from a
      // user-initiated pause/cancel abort (terminal).
      let idleStalled = false;

      // Idle watchdog: unlike XMLHttpRequest.timeout (which is an absolute
      // deadline from send() and fires even when bytes are still streaming), we
      // only abort a chunk that has made NO forward progress for the idle
      // window. Slow-but-active links therefore keep uploading instead of being
      // killed mid-transfer, which stopped the progress-jump-back / repeated
      // timeout / hard-failure spiral over slow VPNs.
      let watchdog: ReturnType<typeof setInterval> | null = null;
      const disposeWatchdog = () => {
        if (watchdog) {
          clearInterval(watchdog);
          watchdog = null;
        }
      };
      const armWatchdog = () => {
        if (watchdog) clearInterval(watchdog);
        watchdog = setInterval(() => {
          const cur = handle.loaded;
          if (cur <= handle.lastProgressAt) {
            // No forward progress since the last tick -> treat as stalled and
            // surface a retryable error (the engine retries the SAME chunk with
            // its monotonic in-flight bytes preserved, so progress never jumps
            // backwards).
            idleStalled = true;
            xhr.abort();
          } else {
            handle.lastProgressAt = cur;
          }
        }, CHUNK_IDLE_TIMEOUT_MS);
      };

      xhr.upload.onprogress = (e: ProgressEvent) => {
        if (!e.lengthComputable) return;
        handle.loaded = e.loaded;
        handle.lastProgressAt = e.loaded;
        this.updateChunkProgress(id, runtime, chunk.index, e.loaded);
        armWatchdog();
      };
      xhr.upload.onloadstart = () => {
        handle.lastProgressAt = 0;
        armWatchdog();
      };

      xhr.onload = () => {
        runtime.items.delete(chunk.chunkId);
        disposeWatchdog();
        if (xhr.status >= 200 && xhr.status < 300) {
          // The backend returns a sliding expiry after every confirmed chunk.
          // Keep the persisted local TTL aligned with it.
          const expiresAt = readExpiresAt(xhr);
          if (expiresAt) session.expiresAt = expiresAt;
          resolve();
        } else if (xhr.status === 0) {
          reject(new UploadExecutorError("network"));
        } else if (xhr.status === 413) {
          reject(new UploadExecutorError("server", xhr.status, "Chunk too large"));
        } else if (
          responseSaysSessionCancelled(
            xhr.responseText,
            getResponseHeader(xhr, "X-Upload-Session-Error"),
          )
        ) {
          reject(new UploadExecutorError("cancelled", xhr.status));
        } else if (
          xhr.status === 404 ||
          xhr.status === 410 ||
          (xhr.status === 422 &&
            responseSaysSessionGone(
              xhr.responseText,
              getResponseHeader(xhr, "X-Upload-Session-Error"),
            ))
        ) {
          // 404 means GC removed the session; 410 is the explicit expired
          // response. Both require a new session, not more retries.
          reject(new UploadExecutorError("session", xhr.status));
        } else {
          reject(new UploadExecutorError("server", xhr.status));
        }
      };
      xhr.onerror = () => {
        runtime.items.delete(chunk.chunkId);
        disposeWatchdog();
        reject(new UploadExecutorError("network"));
      };
      xhr.ontimeout = () => {
        runtime.items.delete(chunk.chunkId);
        disposeWatchdog();
        reject(new UploadExecutorError("timeout"));
      };
      xhr.onabort = () => {
        runtime.items.delete(chunk.chunkId);
        disposeWatchdog();
        // Idle-stall aborts are retryable (like timeouts); user pause/cancel
        // aborts are terminal.
        reject(new UploadExecutorError(idleStalled ? "timeout" : "abort"));
      };

      try {
        // Reuse the same auth context the axios wrapper would attach so the
        // chunk request is authenticated and tenant/instructor-scoped.
        xhr.open(session.uploadMethod || "PUT", url, true);
        xhr.withCredentials = true;
        Object.entries(mediaUploadHeaders()).forEach(([key, value]) => {
          xhr.setRequestHeader(key, value);
        });
        Object.entries(session.headers || {}).forEach(([k, v]) => xhr.setRequestHeader(k, String(v)));
        // Send chunks as opaque binary so the backend can stream the raw body
        // (and Laravel never attempts to parse the payload as form/JSON).
        xhr.setRequestHeader("Content-Type", "application/octet-stream");
        xhr.setRequestHeader("Content-Range", contentRange(chunk, session.size));
        xhr.setRequestHeader("X-Chunk-Index", String(chunk.index));
        xhr.setRequestHeader("X-Chunk-Hash", chunk.hash ?? "");
        xhr.send(blob);
      } catch (e) {
        runtime.items.delete(chunk.chunkId);
        disposeWatchdog();
        reject(e instanceof Error ? (e as UploadExecutorError) : new UploadExecutorError("unknown"));
      }
    });
  }

  private updateChunkProgress(id: string, runtime: ItemRuntime, chunkIndex: number, loaded: number): void {
    // Per-chunk in-flight bytes are monotonic: a retry of the same chunk must
    // never report less than what it had already transferred, so global
    // progress can never dip while a chunk is being re-uploaded.
    const { state } = this.progressState(runtime);
    const next = setInFlight(state, chunkIndex, loaded);
    runtime.chunkLoaded = next.inFlight;

    const now = Date.now();
    if (!runtime.uploadStartedAt) {
      runtime.uploadStartedAt = now;
    }

    const uploadedBytes = this.currentUploadedBytes(runtime);

    const deltaBytes = uploadedBytes - runtime.lastUploadedBytes;
    runtime.lastUploadedBytes = uploadedBytes;

    if (deltaBytes > 0 && now > runtime.uploadStartedAt) {
      runtime.speedSamples.push({ bytes: deltaBytes, timestamp: now });

      // Keep only the last 5 seconds of samples for a responsive rolling window.
      const windowMs = 5_000;
      const cutoff = now - windowMs;
      while (runtime.speedSamples.length > 0 && runtime.speedSamples[0]!.timestamp < cutoff) {
        runtime.speedSamples.shift();
      }
    }

    this.updateProgress(id, runtime);
  }

  private computeSpeed(runtime: ItemRuntime): number {
    const samples = runtime.speedSamples;
    if (samples.length === 0) return 0;

    const now = Date.now();
    const windowMs = 5_000;
    const cutoff = now - windowMs;
    const recent = samples.filter((s) => s.timestamp >= cutoff);

    if (recent.length === 0) return 0;

    const totalBytes = recent.reduce((sum, s) => sum + s.bytes, 0);
    const elapsedMs = now - recent[0]!.timestamp;

    if (elapsedMs <= 0) return 0;

    // bytes per second
    return (totalBytes / elapsedMs) * 1_000;
  }

  private updateChunk(runtime: ItemRuntime, chunk: UploadChunk, patch: Partial<UploadChunk>): void {
    Object.assign(chunk, patch);
    runtime.session.completedChunks = runtime.chunks.filter((c) => c.status === "uploaded").length;
    runtime.session.failedChunks = runtime.chunks.filter((c) => c.status === "failed").length;
    runtime.session.currentChunk = runtime.chunks.find((c) => c.status !== "uploaded")?.index ?? runtime.session.totalChunks;
    this.patchSession(runtime.session);
  }

  /**
   * Build the pure progress state backing this runtime so accounting delegates
   * to the testable monotonic model in progressAccounting.ts.
   */
  private progressState(runtime: ItemRuntime): {
    state: { completedBytes: number; inFlight: Map<number, number>; totalBytes: number };
    chunks: { index: number; size: number; status: "pending" | "hashing" | "uploading" | "uploaded" | "failed" }[];
  } {
    return {
      state: {
        completedBytes: runtime.uploadedBytes,
        inFlight: runtime.chunkLoaded,
        totalBytes: runtime.session.size || 0,
      },
      chunks: runtime.chunks as { index: number; size: number; status: "pending" | "hashing" | "uploading" | "uploaded" | "failed" }[],
    };
  }

  /**
   * Fold any chunks that are now marked "uploaded" into the monotonic byte
   * accumulator. Never subtracts: the accumulator only grows and is reconciled
   * with the completed-chunk set after recovery/retry.
   */
  private trackCompletedBytes(runtime: ItemRuntime): void {
    const { state, chunks } = this.progressState(runtime);
    runtime.uploadedBytes = foldCompletedBytes(state, chunks).completedBytes;
  }

  /**
   * Aggregate uploaded bytes = monotonic completed bytes + in-flight bytes of
   * chunks that are not yet complete. This is the single source of truth for
   * progress/speed so parallel chunks never overwrite each other and retries
   * never subtract already-counted bytes.
   */
  private currentUploadedBytes(runtime: ItemRuntime): number {
    const { state, chunks } = this.progressState(runtime);
    return currentUploadedBytes(state, chunks);
  }

  private updateProgress(id: string, runtime: ItemRuntime): void {
    const session = runtime.session;
    const uploadedBytes = this.currentUploadedBytes(runtime);

    const total = session.size || 1;
    const progress = progressPercent(uploadedBytes, total);
    const completedChunks = session.completedChunks;
    const item = useUploadManagerStore.getState().items[id];

    const rawSpeed = this.computeSpeed(runtime);
    // Smooth the speed to avoid a jittery display. Critically, when there is no
    // recent throughput (rawSpeed === 0, e.g. during hashing / backoff / a
    // transient network stall) we do NOT keep decaying the previously smoothed
    // value toward zero. Decaying on zero-byte progress events drove the
    // displayed speed to ~0, which made `eta = remaining / speed` explode to
    // astronomically large (effectively infinite) estimates. Instead we report
    // zero speed and an unknown ETA so the UI never shows a fake, ballooning
    // countdown.
    const prevSpeed = item?.speed ?? 0;
    const smoothing = UPLOAD_SPEED_SMOOTHING;
    const speed = rawSpeed > 0
      ? (prevSpeed > 0 ? prevSpeed * (1 - smoothing) + rawSpeed * smoothing : rawSpeed)
      : 0;

    if (speed > 0) networkMonitor.reportSpeed(speed);

    const remaining = session.size - uploadedBytes;
    // A stable ETA never fabricates a ballooning countdown: estimates beyond
    // the sane horizon (an actively-progressing but very slow link) are
    // reported as unknown instead of a multi-hour/day figure that only alarms
    // the user. The UI renders null as "—".
    const rawEta = speed > 0 && remaining > 0 ? remaining / speed : null;
    const eta = boundEta(rawEta, UPLOAD_ETA_SHOW_MAX_SECONDS);

    let warning = item?.warning ?? null;
    if (speed > 0 && speed < UPLOAD_SLOW_THRESHOLD && item?.warning?.type !== "large") {
      warning = { type: "slow", message: "سرعة الرفع منخفضة" };
    } else if (speed >= UPLOAD_SLOW_THRESHOLD && item?.warning?.type === "slow") {
      warning = null;
    }

    this.setItem(id, {
      progress,
      uploadedChunks: completedChunks,
      speed,
      eta,
      warning,
    });
  }

  private async verifyFile(id: string, runtime: ItemRuntime): Promise<void> {
    const session = runtime.session;
    if (session.fileHash) return; // already verified in a prior session
    const ordered = [...runtime.chunks].sort((a, b) => a.index - b.index);
    const fileHash = await hashPool.combine(ordered.map((c) => c.hash ?? ""));
    session.fileHash = fileHash;
    this.patchSession(session);
    this.setItem(id, { fileHash, checksumVerified: true });
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const t = setTimeout(resolve, ms);
      // keep a handle so cancel can clear it if needed
      void t;
    });
  }

  private handleError(id: string, raw: UploadExecutorError): void {
    const apiResponse = (raw as unknown as {
      response?: { status?: number; data?: { message?: string; code?: string } };
    })?.response;
    const err = raw instanceof UploadExecutorError
      ? raw
      : new UploadExecutorError(
          "server",
          apiResponse?.status,
          apiResponse?.data?.message,
        );
    const runtime = this.runtimes.get(id);
    if (runtime) {
      for (const handle of runtime.items.values()) {
        if (handle.abortReason === "pause") handle.xhr.abort();
      }
    }

    const current = useUploadManagerStore.getState().items[id];
    if (!current) return;

    if (err.kind === "abort") {
      return; // handled by pause/cancel paths
    }

    if (err.kind === "offline") {
      this.setItem(id, {
        status: "paused",
        speed: 0,
        eta: null,
        error: { type: "offline", message: buildErrorMessage("offline"), retryable: false },
      });
      if (runtime) {
        runtime.session.status = "paused";
        this.patchSession(runtime.session);
      }
      return;
    }

    if (err.kind === "cancelled" || isSessionCancelledError(err)) {
      this.markServerCancelled(id, runtime);
      return;
    }

    if (err.kind === "session") {
      // Replace the dead session once and requeue; never fail a large upload
      // just because its server-side session crossed an expiry/GC boundary.
      if (runtime && runtime.sessionRestarts < UPLOAD_SESSION_RESTART_MAX) {
        void this.restartAndRequeue(id, runtime);
      } else {
        this.setItem(id, {
          status: "failed",
          error: {
            type: "session",
            message: "تعذر تجديد جلسة الرفع. أعد المحاولة من مدير الرفع.",
            retryable: false,
            code: err.status,
          },
          speed: 0,
          eta: null,
          finishedAt: Date.now(),
        });
        this.emitSettled();
        this.broadcast("upload-failed");
      }
      return;
    }

    // 402 means the tenant wallet / Bunny hosting has no balance: surface the
    // authoritative Arabic message immediately instead of retrying 4 times.
    if (err.status === 402) {
      const message = err.message && err.message !== "server"
        ? err.message
        : "رصيد محفظتك لا يكفي لرفع فيديوهات جديدة، يرجى شحن الرصيد ثم إعادة المحاولة.";
      this.setItem(id, {
        status: "failed",
        error: { type: "quota", message, retryable: false, code: 402 },
        speed: 0,
        eta: null,
        finishedAt: Date.now(),
      });
      this.emitSettled();
      this.broadcast("upload-failed");
      toast.error("تم رفض الرفع لعدم توفر الرصيد", { description: message });
      return;
    }

    const type: UploadErrorType =
      err.kind === "network"
        ? "network"
        : err.kind === "timeout"
          ? "timeout"
          : err.kind === "server"
            ? "server"
            : "unknown";

    const retryable = type === "network" || type === "timeout" || type === "server" || type === "unknown";

    if (retryable && current.retryCount < UPLOAD_MAX_RETRIES) {
      const next = current.retryCount + 1;
      const delay = Math.min(UPLOAD_RETRY_MAX_DELAY, UPLOAD_RETRY_BASE_DELAY * Math.pow(2, next - 1));
      const message = buildErrorMessage(type, err.status);
      this.setItem(id, {
        status: "retrying",
        retryCount: next,
        error: { type, message, retryable: true },
        retryAt: Date.now() + delay,
        speed: 0,
        eta: null,
      });
      if (runtime) {
        runtime.session.status = "paused";
        this.patchSession(runtime.session);
      }

      const timer = setTimeout(() => {
        const rt = this.runtimes.get(id);
        if (rt) rt.retryTimers.delete(id);
        const cur = useUploadManagerStore.getState().items[id];
        if (!cur || cur.status !== "retrying") return;
        if (!networkMonitor.isOnline()) {
          this.setItem(id, { status: "paused", retryAt: null });
          return;
        }
        this.setItem(id, { status: "queued", retryAt: null, error: null });
        if (this.runtimes.get(id)) {
          this.runtimes.get(id)!.session.status = "active";
        }
        this.processQueue();
      }, delay);
      if (runtime) runtime.retryTimers.set(id, timer);
      return;
    }

    const message = buildErrorMessage(type, err.status);
    const finalError: UploadError = { type, message, retryable: false, code: err.status };
    this.setItem(id, {
      status: "failed",
      error: finalError,
      speed: 0,
      eta: null,
      finishedAt: Date.now(),
    });
    if (runtime) {
      runtime.session.status = "failed";
      this.patchSession(runtime.session);
    }
    this.emitSettled();
    this.broadcast("upload-failed");
    toast.error("فشل رفع الملف", { description: `${current.filename}: ${message}` });
  }

  /** Recover from a dead session, then let the queue continue automatically. */
  private async restartAndRequeue(id: string, runtime: ItemRuntime): Promise<void> {
    try {
      const intent = await this.restartRemoteSession(id, runtime);
      this.applyIntent(id, runtime, intent);
      this.setItem(id, { status: "queued", error: null, retryAt: null, retryCount: 0 });
      this.processQueue();
    } catch (err) {
      // Creating the replacement session is itself a network operation; treat
      // that failure as an ordinary retryable error.
      this.handleError(id, new UploadExecutorError("network", undefined, String(err)));
    }
  }

  /* ----------------------------- Controls ----------------------------- */

  pause(id: string): void {
    const runtime = this.runtimes.get(id);
    if (runtime) {
      for (const handle of runtime.items.values()) {
        handle.abortReason = "pause";
        handle.xhr.abort();
      }
      runtime.session.status = "paused";
      this.patchSession(runtime.session);
    }
    useUploadManagerStore.getState().pauseItem(id);
  }

  resume(id: string): void {
    useUploadManagerStore.getState().resumeItem(id);
    this.processQueue();
  }

  cancel(id: string): void {
    const runtime = this.runtimes.get(id);
    this.abortRuntime(id, runtime);
    useUploadManagerStore.getState().cancelItem(id);
    if (runtime?.session.remoteSessionId) {
      mediaLibraryService.cancelUploadSession(String(runtime.session.remoteSessionId)).catch(() => {});
    }
  }

  retry(id: string): void {
    const runtime = this.runtimes.get(id);
    const item = useUploadManagerStore.getState().items[id];
    if (runtime) {
      if (item?.error?.type === "session") {
        // A manual retry after an exhausted session recovery starts clean.
        runtime.session.remoteSessionId = null;
        runtime.sessionRestarts = 0;
      }
      // reset failed chunks back to pending with a fresh retry budget
      for (const chunk of runtime.chunks) {
        if (chunk.status === "failed") {
          chunk.status = "pending";
          chunk.retryCount = 0;
          chunk.uploadedAt = null;
        }
      }
      runtime.session.status = "active";
      this.patchSession(runtime.session);
    }
    useUploadManagerStore.getState().retryItem(id);
    this.processQueue();
  }

  remove(id: string): void {
    const runtime = this.runtimes.get(id);
    this.abortRuntime(id, runtime);
    useUploadManagerStore.getState().removeItem(id);
    if (runtime?.session.remoteSessionId) {
      mediaLibraryService.cancelUploadSession(String(runtime.session.remoteSessionId)).catch(() => {});
    }
  }

  pauseAll(): void {
    const { order } = useUploadManagerStore.getState();
    for (const id of order) {
      const runtime = this.runtimes.get(id);
      if (runtime) {
        for (const handle of runtime.items.values()) {
          handle.abortReason = "pause";
          handle.xhr.abort();
        }
        runtime.session.status = "paused";
        this.patchSession(runtime.session);
      }
    }
    useUploadManagerStore.getState().applyBulkAction("pause-all");
  }

  resumeAll(): void {
    useUploadManagerStore.getState().applyBulkAction("resume-all");
    this.processQueue();
  }

  cancelAll(): void {
    const { order } = useUploadManagerStore.getState();
    for (const id of order) this.cancel(id);
  }

  retryFailed(): void {
    useUploadManagerStore.getState().applyBulkAction("retry-failed");
    this.processQueue();
  }

  clearCompleted(): void {
    useUploadManagerStore.getState().applyBulkAction("clear-completed");
  }

  clearFailed(): void {
    useUploadManagerStore.getState().applyBulkAction("clear-failed");
  }

  /* --------------------------- Recovery --------------------------- */

  /** Recover persisted sessions after a refresh / crash / closed tab. */
  async recoverSessions(): Promise<number> {
    if (this.recoveryRan) return 0;
    this.recoveryRan = true;

    try {
      await sessionStore.pruneExpired();
    } catch {
      // ignore
    }

    const records = await sessionStore.loadAll();
    let recovered = 0;

    for (const record of records) {
      if (record.session.status === "completed" || record.session.status === "expired") {
        continue;
      }
      recovered += 1;
      this.hydrateFromRecord(record);
      // Briefly show "recovering" before the queue starts. `run()` now performs
      // the authoritative server reconciliation (and renews the session TTL)
      // via ensureRemoteSession(), including handling an expired/purged one.
      this.setItem(record.session.sessionId, { status: "recovering" });
    }

    // Transition all recovering items to queued so processQueue picks them up.
    const state = useUploadManagerStore.getState();
    for (const id of state.order) {
      if (state.items[id]?.status === "recovering") {
        this.setItem(id, { status: "queued" });
      }
    }

    if (recovered > 0) {
      toast.info(`تم استئناف ${recovered} رفع غير مكتمل`, {
        description: "الجلسات استُرجعت تلقائياً من التخزين المحلي",
      });
    }
    this.processQueue();
    return recovered;
  }

  private hydrateFromRecord(record: PersistedUploadRecord): void {
    const { session, chunks, blob } = record;
    const library = session.library ?? libraryForType(session.category);
    session.library = library;

    const runtime: ItemRuntime = {
      sessionId: session.sessionId,
      uploadId: session.uploadId,
      blob,
      session: { ...session, status: "active" },
      chunks: chunks.map((c) => ({ ...c })),
      chunkLoaded: new Map(),
      items: new Map(),
      retryTimers: new Map(),
      speedSamples: [],
      uploadStartedAt: null,
      lastUploadedBytes: 0,
      uploadedBytes: 0,
      finalizeAbort: null,
      sessionRestarts: 0,
    };
    this.runtimes.set(session.sessionId, runtime);

    // Rebuild a UI item for the recovered upload.
    const item: UploadItem = {
      id: session.sessionId,
      file: blob as File,
      preview: null,
      filename: session.filename,
      size: session.size,
      mime: session.mime,
      category: session.category,
      library,
      progress: 0,
      speed: 0,
      eta: null,
      status: "queued",
      retryCount: 0,
      chunkCount: session.totalChunks,
      uploadedChunks: session.completedChunks,
      chunkSize: session.chunkSize,
      resumable: session.totalChunks > 1,
      recovered: true,
      fileHash: session.fileHash,
      checksumVerified: session.fileHash !== null,
      error: null,
      warning: session.size > 5 * 1024 * 1024 ? { type: "large", message: "ملف كبير الحجم" } : null,
      retryAt: null,
      createdAt: session.startedAt,
      startedAt: session.startedAt,
      finishedAt: null,
      assetId: null,
      cdnUrl: null,
      folderId: session.folderId,
    };
    useUploadManagerStore.getState().enqueue([item]);
  }

  /* ------------------------ Background Sync ------------------------ */

  private registerBackgroundSync(): void {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    try {
      navigator.serviceWorker.ready
        .then((reg) => {
          const sync = (reg as ServiceWorkerRegistration & { sync?: { register(tag: string): Promise<void> } }).sync;
          return sync?.register(UPLOAD_SYNC_TAG);
        })
        .catch(() => {
          // Background sync unavailable — uploads still continue in the tab.
        });
    } catch {
      // graceful fallback
    }
  }
}

export const uploadEngine = new UploadEngine();
export { uploadGuard } from "./uploadGuard";
export { UPLOAD_PERMISSION };
export { networkMonitor } from "./networkMonitor";
export type { UploadSource };
