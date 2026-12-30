"use client";

import { memo, useMemo, useRef, useEffect, useCallback, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  X,
  Clock,
  MonitorPlay,
  VideoOff,
  Loader2,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import Hls from "hls.js";
import { useLessonVideo } from "../hooks";
import { formatDuration } from "../utils";
import { ACCENT } from "../brand";
import type { PublicCourseLesson } from "../types";

interface CourseVideoPlayerProps {
  slug: string;
  lesson: PublicCourseLesson;
  onClose: () => void;
}

const SKIP_SECONDS = 10;

interface WebkitDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface WebkitFullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

function isHlsUrl(url: string): boolean {
  try {
    const path = new URL(url).pathname.toLowerCase();
    return path.endsWith(".m3u8") || path.includes(".m3u8?");
  } catch {
    return url.toLowerCase().includes(".m3u8");
  }
}

/** ------------------------------------------------------------------ */
/*  Bunny iframe player via postMessage                               */
/* ------------------------------------------------------------------ */

function bunnyCommand(
  iframe: HTMLIFrameElement,
  method: string,
  value?: unknown,
  listener?: string,
) {
  if (!iframe.contentWindow) return;
  iframe.contentWindow.postMessage(
    {
      context: "player.js",
      version: "0.0.0.0",
      method,
      value,
      ...(listener ? { listener } : {}),
    },
    "*",
  );
}

interface NativeControlsProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  isPlaying: boolean;
  duration: number;
  currentTime: number;
  onPlayPause: () => void;
  onSkipBack: () => void;
  onSkipForward: () => void;
  onSeek: (seconds: number) => void;
  onVolume: (volume: number) => void;
  onMute: () => void;
  onFullscreen: () => void;
  onSpeed: (rate: number) => void;
}

function NativeControls({
  videoRef,
  isPlaying,
  duration,
  currentTime,
  onPlayPause,
  onSkipBack,
  onSkipForward,
  onSeek,
  onVolume,
  onMute,
  onFullscreen,
  onSpeed,
}: NativeControlsProps) {
  const isMuted = useRef(videoRef.current?.muted ?? false);
  const volume = useRef(videoRef.current?.volume ?? 1);
  const [isHovered, setIsHovered] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [localDuration, setLocalDuration] = useState(duration);

  const clearHide = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
  }, []);

  const scheduleHide = useCallback(() => {
    clearHide();
    hideTimer.current = setTimeout(() => setShowControls(false), 3000);
  }, [clearHide]);

  useEffect(() => {
    const onMouseMove = () => {
      setShowControls(true);
      scheduleHide();
    };
    const onMouseLeave = () => scheduleHide();

    const el = videoRef.current;
    if (!el) return;
    el.addEventListener("mousemove", onMouseMove);
    el.addEventListener("mouseleave", onMouseLeave);
    scheduleHide();

    return () => {
      el.removeEventListener("mousemove", onMouseMove);
      el.removeEventListener("mouseleave", onMouseLeave);
      clearHide();
    };
  }, [scheduleHide, clearHide]);

  const handleKey = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === " ") {
        e.preventDefault();
        onPlayPause();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        onSkipBack();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        onSkipForward();
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        onFullscreen();
      } else if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        onMute();
      }
    },
    [onPlayPause, onSkipBack, onSkipForward, onFullscreen, onMute],
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [handleKey]);

  const percent = localDuration > 0 ? (currentTime / localDuration) * 100 : 0;
  const bufferedPercent =
    localDuration > 0 && videoRef.current?.buffered.length
      ? (videoRef.current.buffered.end(0) / localDuration) * 100
      : 0;

  return (
    <div
      className="relative aspect-video w-full bg-black overflow-hidden"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <video
        ref={videoRef}
        className="h-full w-full"
        playsInline
        onPlay={() => onPlayPause()}
        onPause={() => onPlayPause()}
        onSeeked={(e) => {
          const v = e.target as HTMLVideoElement;
          onSeek(v.currentTime);
        }}
        onLoadedMetadata={(e) => {
          const v = e.target as HTMLVideoElement;
          setLocalDuration(v.duration);
          onSeek(v.currentTime);
        }}
        onTimeUpdate={(e) => {
          const v = e.target as HTMLVideoElement;
          onSeek(v.currentTime);
        }}
      />

      {/* Controls overlay */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.2 }}
        className="absolute inset-0 flex flex-col pointer-events-none z-20"
        onClick={() => {
          setShowControls(true);
          scheduleHide();
        }}
      >
          <div className="absolute top-0 left-0 right-0 px-3 py-2 flex items-center justify-between pointer-events-auto bg-black/40 backdrop-blur-sm">
            <div className="flex items-center gap-2">
              <div
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white"
                style={{ background: "var(--brand-primary)" }}
              >
                <MonitorPlay style={{ width: 16, height: 16 }} />
              </div>
              <div className="pointer-events-auto min-w-0">
                <h2 className="line-clamp-1 text-sm font-bold text-white sm:text-base">
                  {""}
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={onFullscreen}
              className="pointer-events-auto inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-black/60 text-white hover:bg-white/10 transition-colors"
              aria-label="شاشة كاملة"
            >
              <Maximize className="h-4 w-4" />
            </button>
          </div>

          <div className="absolute bottom-0 left-0 right-0 px-4 py-3 pointer-events-auto z-20 bg-gradient-to-t from-black/80 via-black/40 to-transparent backdrop-blur-sm">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onPlayPause}
                className="pointer-events-auto inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/60 text-white hover:bg-white/10 active:scale-95 transition-all"
                aria-label="تشغيل / إيقاف"
              >
                {isPlaying ? (
                  <Pause className="h-5 w-5" />
                ) : (
                  <Play className="h-5 w-5" />
                )}
              </button>

              <button
                type="button"
                onClick={onSkipBack}
                className="pointer-events-auto inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-black/50 text-white hover:bg-white/10 active:scale-95 transition-all"
                aria-label="إرجاع 10 ثواني"
                title="- 10ث"
              >
                <SkipBack className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onSkipForward}
                className="pointer-events-auto inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-black/50 text-white hover:bg-white/10 active:scale-95 transition-all"
                aria-label="تقديم 10 ثواني"
                title="+ 10ث"
              >
                <SkipForward className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 flex items-center gap-2 pointer-events-auto">
              <span className="text-[10px] text-white/70 min-w-[40px] text-right">
                {formatDuration(currentTime)}
              </span>
              <div
                className="flex-1 h-1.5 bg-white/20 rounded-full cursor-pointer relative group"
                onMouseDown={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const offsetX = e.clientX - rect.left;
                  const ratio = Math.max(0, Math.min(1, offsetX / rect.width));
                  const targetTime = ratio * duration;
                  onSeek(targetTime);
                  const v = videoRef.current;
                  if (v) v.currentTime = targetTime;
                }}
              >
                <div
                  className="absolute left-0 top-0 h-full bg-white/30 rounded-full"
                  style={{ width: `${percent}%` }}
                />
                <div
                  className="absolute left-0 top-0 h-full bg-white/30 rounded-full"
                  style={{ width: `${bufferedPercent}%` }}
                />
                <div
                  className="absolute top-1/2 -translate-y-1/2 w-3 h-3 bg-white rounded-full shadow-md opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none"
                  style={{ left: `${percent}%`, transform: "translate(-50%, -50%)" }}
                />
              </div>
              <span className="text-[10px] text-white/70 min-w-[40px]">
                {formatDuration(duration)}
              </span>
            </div>

            <div className="ml-3 flex items-center gap-2">
              <button
                type="button"
                onClick={onMute}
                className="pointer-events-auto inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-black/50 text-white hover:bg-white/10 active:scale-95 transition-all"
                aria-label="كتم الصوت"
              >
                {isMuted.current || volume.current === 0 ? (
                  <VolumeX className="h-4 w-4" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => onSpeed(1.5)}
                className="pointer-events-auto inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-black/50 text-xs font-medium text-white hover:bg-white/10 transition-all"
              >
                1.5×
              </button>

              <button
                type="button"
                onClick={onFullscreen}
                className="pointer-events-auto inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-black/60 text-white hover:bg-white/10 transition-colors"
                aria-label="شاشة كاملة"
              >
                <Maximize className="h-4 w-4" />
              </button>
            </div>
          </div>
         </motion.div>
     </div>
  );
}

/** ------------------------------------------------------------------ */
/*  Main player                                                       */
/* ------------------------------------------------------------------ */

function CourseVideoPlayerInner({ slug, lesson, onClose }: CourseVideoPlayerProps) {
  const prefersReduced = useReducedMotion();

  const {
    data: videoData,
    isLoading,
    isFetching,
  } = useLessonVideo(slug, lesson.id);

  const embedUrl = useMemo(() => {
    if (!videoData?.video?.embed_url) return null;
    return `${videoData.video.embed_url}?autoplay=true&preload=true&responsive=true`;
  }, [videoData]);

  const playbackUrl = videoData?.video?.playback_url ?? null;
  const thumbnailUrl = videoData?.video?.thumbnail_url ?? null;

  const hasVideo = !!embedUrl || !!playbackUrl;
  const busy = isLoading || (isFetching && !videoData);

  // Player state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [seekHint, setSeekHint] = useState<{ dir: "back" | "forward"; key: number } | null>(null);

  // Refs
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const playerFrameRef = useRef<HTMLDivElement>(null);
  const bunnyReadyRef = useRef(false);
  const currentTimeRef = useRef(0);
  const durationRef = useRef(0);
  const pendingSeekRef = useRef<{ delta: number; listener: string } | null>(null);
  const seekHintTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => { if (seekHintTimer.current) clearTimeout(seekHintTimer.current); }, []);

  /**
   * Seek relative to the player's real current time (queried live from Bunny
   * via player.js when available), with an accurate duration clamp and a
   * short visual confirmation. Never relies on stale React render state.
   */
  const applySeek = useCallback((base: number, delta: number) => {
    const max = durationRef.current > 0 ? durationRef.current : Infinity;
    const target = Math.min(max, Math.max(0, base + delta));
    const v = videoRef.current;
    if (v) {
      const nativeMax = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : Infinity;
      v.currentTime = Math.min(nativeMax, target);
    } else if (iframeRef.current && bunnyReadyRef.current) {
      bunnyCommand(iframeRef.current, "setCurrentTime", target);
    }
    currentTimeRef.current = target;
    setCurrentTime(target);
    setSeekHint({ dir: delta < 0 ? "back" : "forward", key: Date.now() });
    if (seekHintTimer.current) clearTimeout(seekHintTimer.current);
    seekHintTimer.current = setTimeout(() => setSeekHint(null), 650);
  }, []);

  // HLS setup / teardown
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !playbackUrl || !isHlsUrl(playbackUrl)) return;

    if (!Hls.isSupported()) {
      el.src = playbackUrl;
      el.play().catch(() => {});
      return;
    }

    const hls = new Hls({ enableWorker: true });
    hlsRef.current = hls;
    hls.loadSource(playbackUrl);
    hls.attachMedia(el);

    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      el.play().catch(() => {});
      setIsPlaying(true);
    });

    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (data.fatal) {
        hls.destroy();
        hlsRef.current = null;
        el.src = playbackUrl;
        el.play().catch(() => {});
      }
    });

    return () => {
      hls.destroy();
      hlsRef.current = null;
    };
  }, [playbackUrl]);

  // Bunny postMessage listener
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow)
        return;
      const message = typeof event.data === "string"
        ? (() => { try { return JSON.parse(event.data); } catch { return null; } })()
        : event.data;
      if (!message || (message.context && message.context !== "player.js")) return;
      const ev = message.event;
      const data = message.value ?? message.data ?? {};
      if (ev === "ready") {
        bunnyReadyRef.current = true;
        bunnyCommand(iframeRef.current, "addEventListener", "timeupdate", "lesson-timeupdate");
        bunnyCommand(iframeRef.current, "addEventListener", "play", "lesson-play");
        bunnyCommand(iframeRef.current, "addEventListener", "pause", "lesson-pause");
        bunnyCommand(iframeRef.current, "addEventListener", "ended", "lesson-ended");
        bunnyCommand(iframeRef.current, "play");
        setIsPlaying(true);
      } else if (ev === "getCurrentTime") {
        const pending = pendingSeekRef.current;
        if (
          pending &&
          (!message.listener || message.listener === pending.listener) &&
          typeof message.value === "number"
        ) {
          pendingSeekRef.current = null;
          applySeek(message.value, pending.delta);
        }
      } else if (ev === "timeupdate") {
        const seconds = data?.seconds ?? data?.currentTime;
        if (typeof seconds === "number") {
          currentTimeRef.current = seconds;
          setCurrentTime(seconds);
        }
        if (typeof data?.duration === "number" && data.duration > 0) {
          durationRef.current = data.duration;
          setDuration(data.duration);
        }
      } else if (ev === "play") {
        setIsPlaying(true);
      } else if (ev === "pause") {
        setIsPlaying(false);
      } else if (ev === "ended") {
        setIsPlaying(false);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [applySeek]);

  // Play / pause
  const onPlayPause = useCallback(() => {
    const v = videoRef.current;
    if (v) {
      if (v.paused) v.play().catch(() => {});
      else v.pause();
      setIsPlaying(!v.paused);
    } else if (iframeRef.current && bunnyReadyRef.current) {
      bunnyCommand(iframeRef.current, isPlaying ? "pause" : "play");
      setIsPlaying(!isPlaying);
    } else if (iframeRef.current) {
      bunnyCommand(iframeRef.current, "play");
      setIsPlaying(true);
    }
  }, [isPlaying]);

  // Skip ±10s — always anchored to the player's real position
  const seekBy = useCallback((delta: number) => {
    const v = videoRef.current;
    if (v) {
      applySeek(v.currentTime, delta);
      return;
    }
    const iframe = iframeRef.current;
    if (!iframe || !bunnyReadyRef.current) {
      applySeek(currentTimeRef.current, delta);
      return;
    }
    const listener = `lesson-seek-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    pendingSeekRef.current = { delta, listener };
    bunnyCommand(iframe, "getCurrentTime", undefined, listener);
    // If the iframe does not answer in time, fall back to the last known position.
    setTimeout(() => {
      if (pendingSeekRef.current?.listener === listener) {
        pendingSeekRef.current = null;
        applySeek(currentTimeRef.current, delta);
      }
    }, 180);
  }, [applySeek]);

  const onSkipBack = useCallback(() => seekBy(-SKIP_SECONDS), [seekBy]);
  const onSkipForward = useCallback(() => seekBy(SKIP_SECONDS), [seekBy]);

  // Seek
  const onSeek = useCallback((seconds: number) => {
    setCurrentTime(seconds);
    const v = videoRef.current;
    if (v) v.currentTime = seconds;
  }, []);

  // Volume / mute
  const onVolume = useCallback((vol: number) => {
    const v = videoRef.current;
    if (v) {
      v.muted = vol === 0;
      v.volume = vol;
    }
  }, []);

  const onMute = useCallback(() => {
    const v = videoRef.current;
    if (v) {
      v.muted = !v.muted;
    }
  }, []);

  // Fullscreen — always fullscreen the container (not the iframe) so the ±10s
  // overlay stays in the browser's top layer alongside Bunny's native controls.
  const requestContainerFullscreen = useCallback((el: HTMLElement): Promise<void> => {
    const node = el as WebkitFullscreenElement;
    if (node.requestFullscreen) {
      return Promise.resolve(node.requestFullscreen({ navigationUI: "hide" }) as unknown as Promise<void>);
    }
    if (node.webkitRequestFullscreen) return Promise.resolve(node.webkitRequestFullscreen());
    return Promise.reject(new Error("Fullscreen API unavailable"));
  }, []);

  const onFullscreen = useCallback(() => {
    const container = playerFrameRef.current;
    const iframe = iframeRef.current;
    if (!container) return;
    const doc = document as WebkitDocument;
    const active = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
    if (active) {
      if (document.exitFullscreen) void document.exitFullscreen().catch(() => {});
      else if (doc.webkitExitFullscreen) void doc.webkitExitFullscreen();
      return;
    }
    void requestContainerFullscreen(container)
      .catch(() => (iframe ? requestContainerFullscreen(iframe) : Promise.reject()))
      .catch(() => {});
  }, [requestContainerFullscreen]);

  useEffect(() => {
    const doc = document as WebkitDocument;
    const syncFullscreen = () => {
      const container = playerFrameRef.current;
      const iframe = iframeRef.current;
      const active = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
      setIsFullscreen(active === container || active === iframe);
    };
    document.addEventListener("fullscreenchange", syncFullscreen);
    document.addEventListener("webkitfullscreenchange", syncFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      document.removeEventListener("webkitfullscreenchange", syncFullscreen);
    };
  }, []);

  // Bunny's "F" shortcut cannot reach the parent through a cross-origin
  // iframe, so keep fullscreen-toggle-by-F available at the page level.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "f" || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.isContentEditable) return;
      e.preventDefault();
      onFullscreen();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onFullscreen]);

  // Speed
  const onSpeed = useCallback((rate: number) => {
    setPlaybackRate(rate);
    const v = videoRef.current;
    if (v) v.playbackRate = rate;
  }, []);

  // Time update from native video
  const onTimeUpdate = useCallback(() => {
    const v = videoRef.current;
    if (v) {
      currentTimeRef.current = v.currentTime;
      setCurrentTime(v.currentTime);
      if (v.duration) {
        durationRef.current = v.duration;
        setDuration(v.duration);
      }
      setIsPlaying(!v.paused);
    }
  }, []);

  const onLoadedMetadata = useCallback(() => {
    const v = videoRef.current;
    if (v?.duration) {
      durationRef.current = v.duration;
      setDuration(v.duration);
    }
  }, []);

  const onPlay = useCallback(() => setIsPlaying(true), []);
  const onPause = useCallback(() => setIsPlaying(false), []);

  return (
    <motion.section
      dir="rtl"
      initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="relative overflow-hidden rounded-3xl border border-border/60 bg-card shadow-xl shadow-black/[0.06] dark:border-white/[0.07]"
    >
      {/* Header bar */}
      <div className="flex items-center gap-3 border-b border-border/50 px-4 py-3 sm:px-5">
        <div
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
          style={{ background: "var(--brand-primary)", boxShadow: "0 4px 14px rgba(0,0,0,0.2)" }}
        >
          <MonitorPlay style={{ width: 18, height: 18 }} />
        </div>

        <div className="min-w-0 flex-1">
          <h2 className="line-clamp-1 text-sm font-extrabold text-foreground sm:text-base">
            {lesson.title}
          </h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground/70">
            <span>مشاهدة المحاضرة</span>
            {(lesson.durationSeconds ?? videoData?.video?.duration_seconds) != null && (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {formatDuration(lesson.durationSeconds ?? videoData?.video?.duration_seconds)}
              </span>
            )}
            {videoData?.video?.available_resolutions?.length ? (
              <span className="text-muted-foreground/50">
                {videoData.video.available_resolutions.join(" • ")}
              </span>
            ) : null}
          </div>
        </div>


        <button
          type="button"
          onClick={onFullscreen}
          aria-label={isFullscreen ? "تصغير الفيديو" : "ملء الشاشة"}
          title={isFullscreen ? "تصغير الفيديو" : "ملء الشاشة"}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border/50 bg-background/60 text-muted-foreground transition-colors hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
        >
          {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق المشغل"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border/50 bg-background/60 text-muted-foreground transition-colors hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Player area */}
      <div className="relative aspect-video w-full bg-black">
        <AnimatePresence mode="popLayout">
          {busy ? (
            <motion.div
              key="loading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0c0d11]"
            >
              <Loader2 className="h-9 w-9 animate-spin" style={{ color: ACCENT }} />
              <p className="text-sm font-semibold text-white/60">جارٍ تجهيز المحاضرة...</p>
              {thumbnailUrl && (
                <img
                  src={thumbnailUrl}
                  alt=""
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25"
                />
              )}
            </motion.div>
          ) : hasVideo ? (
            <motion.div
              key="video"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              ref={playerFrameRef}
              className="absolute inset-0 isolate bg-black"
            >
              {embedUrl ? (
                <>
                  <iframe
                    ref={iframeRef}
                    src={`${embedUrl}${embedUrl.includes("?") ? "&" : "?"}playsinline=true`}
                    title={lesson.title}
                    // Fullscreen is intentionally not delegated to the iframe:
                    // an iframe-owned fullscreen puts the iframe in the
                    // browser's top layer and hides all parent overlays.
                    allow="autoplay; encrypted-media; picture-in-picture"
                    className="h-full w-full border-0"
                    loading="lazy"
                  />
                  {/* Bunny's fullscreen button sits in the bottom-right corner.
                      Cover it so clicking it fullscreens the whole player
                      container — keeping the ±10s shortcuts visible — instead
                      of putting the iframe alone in the top layer. */}
                  <button
                    type="button"
                    onClick={onFullscreen}
                    aria-label={isFullscreen ? "تصغير الفيديو" : "ملء الشاشة"}
                    title={isFullscreen ? "تصغير الفيديو (Esc)" : "ملء الشاشة"}
                    className="absolute bottom-1 right-1 z-40 inline-flex h-11 w-11 items-center justify-center rounded-lg bg-transparent text-transparent transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-95 touch-manipulation"
                  />
                  {isFullscreen && (
                    <button
                      type="button"
                      onClick={onFullscreen}
                      aria-label="تصغير الفيديو"
                      title="تصغير الفيديو (Esc)"
                      className="absolute left-3 top-3 z-40 inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white/85 backdrop-blur-sm transition hover:bg-black/70 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-95 touch-manipulation"
                    >
                      <Minimize className="h-4 w-4" />
                    </button>
                  )}
                  {/* Compact ±10s controls near the edges: never cover Bunny's
                      native fullscreen/control bar, and visible on mobile
                      (iOS iframes need their own compositing layer). */}
                  <div
                    dir="ltr"
                    className="pointer-events-none absolute inset-0 z-30 flex items-center justify-between px-2.5 sm:px-5"
                    style={{ transform: "translateZ(0)" }}
                  >
                    <button
                      type="button"
                      onClick={onSkipBack}
                      aria-label="رجوع 10 ثواني"
                      title="رجوع 10 ثواني"
                      className="pointer-events-auto relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/35 text-white/85 opacity-80 shadow-sm backdrop-blur-sm transition duration-200 hover:scale-105 hover:border-white/40 hover:bg-black/65 hover:opacity-100 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-95 touch-manipulation sm:h-10 sm:w-10 sm:opacity-60"
                    >
                      <RotateCcw className="h-[18px] w-[18px]" />
                      <span className="absolute -bottom-0.5 text-[9px] font-bold leading-none">10</span>
                    </button>
                    <button
                      type="button"
                      onClick={onSkipForward}
                      aria-label="تقديم 10 ثواني"
                      title="تقديم 10 ثواني"
                      className="pointer-events-auto relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/35 text-white/85 opacity-80 shadow-sm backdrop-blur-sm transition duration-200 hover:scale-105 hover:border-white/40 hover:bg-black/65 hover:opacity-100 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-95 touch-manipulation sm:h-10 sm:w-10 sm:opacity-60"
                    >
                      <RotateCw className="h-[18px] w-[18px]" />
                      <span className="absolute -bottom-0.5 text-[9px] font-bold leading-none">10</span>
                    </button>
                  </div>
                  <div
                    className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center"
                    style={{ transform: "translateZ(0)" }}
                  >
                    <AnimatePresence>
                      {seekHint && (
                        <motion.div
                          key={seekHint.key}
                          initial={{ opacity: 0, scale: 0.92 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.96 }}
                          transition={{ duration: 0.16 }}
                          className="flex items-center gap-1.5 rounded-full border border-white/15 bg-black/65 px-3.5 py-1.5 text-xs font-bold text-white shadow-lg backdrop-blur-md"
                        >
                          {seekHint.dir === "back" ? (
                            <RotateCcw className="h-3.5 w-3.5" />
                          ) : (
                            <RotateCw className="h-3.5 w-3.5" />
                          )}
                          <span>{seekHint.dir === "back" ? "-10s" : "+10s"}</span>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </>
              ) : playbackUrl ? (
                <NativeControls
                  videoRef={videoRef}
                  isPlaying={isPlaying}
                  duration={duration}
                  currentTime={currentTime}
                  onPlayPause={onPlayPause}
                  onSkipBack={onSkipBack}
                  onSkipForward={onSkipForward}
                  onSeek={onSeek}
                  onVolume={onVolume}
                  onMute={onMute}
                  onFullscreen={onFullscreen}
                  onSpeed={onSpeed}
                />
              ) : null}
            </motion.div>
          ) : (
            <motion.div
              key="error"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0c0d11] px-6 text-center"
            >
              <VideoOff className="h-9 w-9 text-white/30" />
              <p className="text-sm font-bold text-white/70">تعذر تشغيل هذا الفيديو</p>
              <p className="text-xs text-white/40">
                قد يكون الفيديو غير متاح بعد أو أنك لا تملك صلاحية الوصول إليه.
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.section>
  );
}

const CourseVideoPlayer = memo(CourseVideoPlayerInner);

export { CourseVideoPlayer };
export type { CourseVideoPlayerProps };
