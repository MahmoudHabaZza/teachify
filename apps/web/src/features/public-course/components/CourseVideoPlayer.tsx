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

function bunnyCommand(iframe: HTMLIFrameElement, method: string, value?: unknown) {
  if (!iframe.contentWindow) return;
  iframe.contentWindow.postMessage(
    {
      method,
      value,
      ...(value !== undefined ? { params: JSON.stringify([value]) } : {}),
    },
    "*",
  );
}

interface BunnyControlsProps {
  iframeRef: React.RefObject<HTMLIFrameElement | null>;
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

function BunnyControls({
  iframeRef,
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
}: BunnyControlsProps) {
  const isMuted = useRef(false);
  const volume = useRef(1);
  const [isHovered, setIsHovered] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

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

    const el = iframeRef.current;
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

  const percent = duration > 0 ? (currentTime / duration) * 100 : 0;

  return (
    <div
      className="relative aspect-video w-full bg-black overflow-hidden"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Bunny iframe */}
      <iframe
        ref={iframeRef}
        src={""}
        title="درس فيديو"
        allow="autoplay; fullscreen; picture-in-picture"
        allowFullScreen
        className="h-full w-full border-0"
        loading="lazy"
      />

      {/* Controls overlay */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: showControls ? 1 : 0 }}
        transition={{ duration: 0.2 }}
        className="absolute inset-0 flex flex-col pointer-events-none"
        onClick={() => {
          setShowControls(true);
          scheduleHide();
        }}
      >
          {/* Top bar */}
          <div className="absolute top-0 left-0 right-0 px-3 py-2 flex items-center justify-between pointer-events-auto z-20 bg-black/40 backdrop-blur-sm">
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

          {/* Bottom controls */}
          <div className="absolute bottom-0 left-0 right-0 px-4 py-3 pointer-events-auto z-20 bg-gradient-to-t from-black/80 via-black/40 to-transparent backdrop-blur-sm">
            {/* Play / Skip row */}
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
                <span className="sr-only">إرجاع 10 ثواني</span>
              </button>

              <button
                type="button"
                onClick={onSkipForward}
                className="pointer-events-auto inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-black/50 text-white hover:bg-white/10 active:scale-95 transition-all"
                aria-label="تقديم 10 ثواني"
                title="+ 10ث"
              >
                <SkipForward className="h-4 w-4" />
                <span className="sr-only">تقديم 10 ثواني</span>
              </button>
            </div>

            {/* Progress bar */}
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
                  bunnyCommand(iframeRef.current!, "seek", targetTime);
                }}
              >
                <div
                  className="absolute left-0 top-0 h-full bg-white/30 rounded-full"
                  style={{ width: `0%` }}
                />
                <div
                  className="absolute top-1/2 -translate-y-1/2 w-3 h-3 bg-white rounded-full shadow-md opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none"
                  style={{ left: `${percent}%`, transform: `translate(-50%, -50%)` }}
                />
              </div>
              <span className="text-[10px] text-white/70 min-w-[40px]">
                {formatDuration(duration)}
              </span>
            </div>

            {/* Right side: volume, speed, fullscreen */}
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
                 className="pointer-events-auto inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/60 text-white hover:bg-white/10 transition-all"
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
/*  Native HLS video player with custom controls                      */
/* ------------------------------------------------------------------ */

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
        animate={{ opacity: showControls ? 1 : 0 }}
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

  // Refs
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const bunnyReadyRef = useRef(false);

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
      const { event: ev, data } = event.data ?? {};
      if (ev === "ready") {
        bunnyReadyRef.current = true;
        bunnyCommand(iframeRef.current, "play");
        setIsPlaying(true);
      } else if (ev === "timeupdate") {
        setCurrentTime(data?.currentTime ?? 0);
        if (data?.duration) setDuration(data.duration);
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
  }, []);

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

  // Skip
  const onSkipBack = useCallback(() => {
    const v = videoRef.current;
    if (v) {
      v.currentTime = Math.max(0, v.currentTime - SKIP_SECONDS);
      setCurrentTime(Math.max(0, currentTime - SKIP_SECONDS));
    } else if (iframeRef.current && bunnyReadyRef.current) {
      bunnyCommand(iframeRef.current, "seek", Math.max(0, currentTime - SKIP_SECONDS));
      setCurrentTime(Math.max(0, currentTime - SKIP_SECONDS));
    }
  }, [currentTime]);

  const onSkipForward = useCallback(() => {
    const v = videoRef.current;
    if (v) {
      v.currentTime = Math.min(duration, v.currentTime + SKIP_SECONDS);
      setCurrentTime(Math.min(duration, currentTime + SKIP_SECONDS));
    } else if (iframeRef.current && bunnyReadyRef.current) {
      bunnyCommand(iframeRef.current, "seek", Math.min(duration, currentTime + SKIP_SECONDS));
      setCurrentTime(Math.min(duration, currentTime + SKIP_SECONDS));
    }
  }, [currentTime, duration]);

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

  // Fullscreen
  const onFullscreen = useCallback(() => {
    const el = videoRef.current ?? iframeRef.current;
    if (!el) return;
    if (!isFullscreen) {
      if (el.requestFullscreen) el.requestFullscreen();
      else if ((el as any).webkitRequestFullscreen) (el as any).webkitRequestFullscreen();
      setIsFullscreen(true);
    } else {
      if (document.exitFullscreen) document.exitFullscreen();
      else if ((document as any).webkitExitFullscreen) (document as any).webkitExitFullscreen();
      setIsFullscreen(false);
    }
  }, [isFullscreen]);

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
      setCurrentTime(v.currentTime);
      if (v.duration) setDuration(v.duration);
      setIsPlaying(!v.paused);
    }
  }, []);

  const onLoadedMetadata = useCallback(() => {
    const v = videoRef.current;
    if (v?.duration) setDuration(v.duration);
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
              className="absolute inset-0"
            >
              {embedUrl ? (
                <>
                  <iframe
                    ref={iframeRef}
                    src={embedUrl}
                    title={lesson.title}
                    allow="autoplay; fullscreen; picture-in-picture"
                    allowFullScreen
                    className="h-full w-full border-0"
                    loading="lazy"
                  />
                  <BunnyControls
                    iframeRef={iframeRef}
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
