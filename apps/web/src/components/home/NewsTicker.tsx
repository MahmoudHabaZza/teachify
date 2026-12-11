"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { Megaphone, ArrowLeft, ChevronUp, ChevronDown, Mail, Phone, MapPin, MoreHorizontal } from "lucide-react";
import { usePlatformBranding } from "@/hooks/usePlatformBranding";
import { useBrandColors } from "@/hooks/useBrandColors";
import { usePublicNews } from "@/features/homepage/news/hooks";
import { resolveTicker, contrastText, darkenHex } from "@/features/homepage/news/utils";
import { DEFAULT_TICKER, TOPBAR_SOCIAL_PLATFORMS } from "@/features/homepage/news/types";
import type { NewsItem } from "@/features/homepage/news/types";
import { cn } from "@/lib/cn";
import { NewsTickerLoading } from "@/components/home/NewsTickerLoading";
import { TopbarSocialIcon } from "@/components/home/TopbarSocialIcon";
import {
  AppDropdownMenu,
  AppDropdownMenuContent,
  AppDropdownMenuItem,
  AppDropdownMenuLabel,
  AppDropdownMenuSeparator,
  AppDropdownMenuTrigger,
} from "@/components/ui/AppDropdown";

function NewsChip({
  item,
  accent,
}: {
  item: NewsItem;
  accent: string;
}) {
  const inner = (
    <span className="flex items-center gap-2.5 whitespace-nowrap">
      <span
        className="inline-block h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: accent, boxShadow: `0 0 8px 1px ${accent}` }}
        aria-hidden="true"
      />
      <span className="text-[13px] font-semibold leading-none tracking-wide">
        {item.title}
      </span>
      {item.url && (
        <ArrowLeft className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
      )}
    </span>
  );

  const cls =
    "group/chip mx-1.5 inline-flex items-center rounded-full border border-white/15 bg-white/10 px-4 py-1.5 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:bg-white/20 hover:shadow-md group-hover/marquee:opacity-50 hover:!opacity-100";

  if (item.url) {
    return (
      <a href={item.url} target="_blank" rel="noopener noreferrer" className={cls}>
        {inner}
      </a>
    );
  }

  return <span className={cls}>{inner}</span>;
}

export function NewsTicker({
  className,
  collapsible = true,
  configOverride,
}: {
  className?: string;
  collapsible?: boolean;
  configOverride?: Partial<import("@/features/homepage/news/types").TickerConfig>;
}) {
  const platformBranding = usePlatformBranding();
  const { data, isLoading } = usePublicNews();
  const viewportRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [duration, setDuration] = useState(0);
  const [copies, setCopies] = useState(2);
  const [shift, setShift] = useState(0);
  const [inView, setInView] = useState(true);

  // This is a public-site surface: use the website palette (ألوان الموقع),
  // never the dashboard appearance palette.
  const branding = platformBranding
    ? {
        primary_color: platformBranding.primaryColor,
        secondary_color: platformBranding.secondaryColor,
        accent_color: platformBranding.accentColor,
      }
    : null;
  const resolved = resolveTicker({
    ...data?.ticker,
    ...configOverride,
    topbar: {
      ...DEFAULT_TICKER.topbar,
      ...data?.ticker?.topbar,
      ...configOverride?.topbar,
      socials: {
        ...DEFAULT_TICKER.topbar.socials,
        ...data?.ticker?.topbar?.socials,
        ...configOverride?.topbar?.socials,
      },
    },
  }, branding);
  const { config } = resolved;
  const items = useMemo(() => data?.items ?? [], [data]);

  const { primary, secondary } = useBrandColors();
  const bg = config.bgColor || primary;
  const accent = config.accentColor || secondary;
  const text = config.textColor || contrastText(bg);
  const accentText = contrastText(accent);

  const enabled = config.enabled;
  const isBottom = config.position === "bottom";

  const [collapsed, setCollapsed] = useState(false);
  const [pulling, setPulling] = useState(false);

  useEffect(() => {
    // On phones the ticker must be open on arrival so the news is visible
    // right away, regardless of any previously saved "collapsed" state.
    if (window.matchMedia("(max-width: 768px)").matches) return;

    const frame = window.requestAnimationFrame(() => {
      try {
        setCollapsed(localStorage.getItem("news-ticker-collapsed") === "true");
      } catch {
        // Ignore unavailable storage.
      }
    });

    return () => window.cancelAnimationFrame(frame);
  }, []);
  const dragStartY = useRef<number | null>(null);
  const dragMoved = useRef(false);

  const persistCollapsed = (value: boolean) => {
    setCollapsed(value);
    try {
      localStorage.setItem("news-ticker-collapsed", value ? "true" : "false");
    } catch {
      /* ignore */
    }
  };

  const onHandlePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    dragStartY.current = e.clientY;
    dragMoved.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
    setPulling(true);
  };
  const onHandlePointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (dragStartY.current === null) return;
    const dy = e.clientY - dragStartY.current;
    if (dy > 6) dragMoved.current = true;
    if (dy > 40) {
      dragStartY.current = null;
      setPulling(false);
      persistCollapsed(false);
    }
  };
  const onHandlePointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const moved = dragMoved.current;
    dragStartY.current = null;
    setPulling(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (!moved) persistCollapsed(false);
  };

  const gradient = `linear-gradient(110deg, ${bg} 0%, ${darkenHex(bg, 0.18)} 100%)`;

  // Compute repetitions so the track always overflows the viewport by at
  // least one full set, then animate by exactly one set width (seamless,
  // never an empty gap). The shift distance is passed via a CSS variable.
  useLayoutEffect(() => {
    const measure = () => {
      const setWidth = measureRef.current?.offsetWidth ?? 0;
      const viewWidth = viewportRef.current?.offsetWidth ?? 0;
      if (setWidth <= 0 || viewWidth <= 0) return;
      const needed = Math.max(2, Math.ceil(viewWidth / setWidth) + 1);
      setCopies(needed);
      setShift(setWidth);
      setDuration(setWidth / Math.max(1, config.speed));
    };

    measure();
    const ro = new ResizeObserver(measure);
    if (viewportRef.current) ro.observe(viewportRef.current);
    return () => ro.disconnect();
  }, [items, config.speed]);

  // Reserve space when pinned to the bottom.
  useEffect(() => {
    if (!enabled || config.position !== "bottom" || collapsed) return;
    const root = rootRef.current;
    if (!root) return;
    const height = root.offsetHeight;
    document.body.style.paddingBottom = `${height}px`;
    return () => {
      document.body.style.paddingBottom = "";
    };
  }, [enabled, config.position, collapsed, items]);

  const mounted = !isLoading && enabled;
  useEffect(() => {
    if (!mounted) return;
    const root = rootRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry?.isIntersecting ?? true),
      { rootMargin: "200px 0px" },
    );
    observer.observe(root);
    return () => observer.disconnect();
  }, [mounted]);

  if (isLoading) {
    return <NewsTickerLoading />;
  }

  if (!enabled) {
    return null;
  }

  if (config.layout === "topbar") {
    const topbar = config.topbar;
    if (!topbar?.enabled) return null;
    const topBg = primary;
    const topText = contrastText(topBg);
    const contact = [
      topbar.phone && { href: `tel:${topbar.phone}`, label: topbar.phone, Icon: Phone },
      topbar.email && { href: `mailto:${topbar.email}`, label: topbar.email, Icon: Mail },
      topbar.address && { href: undefined, label: topbar.address, Icon: MapPin },
    ].filter((item): item is { href: string | undefined; label: string; Icon: typeof Phone } => Boolean(item));
    const socialLinks = TOPBAR_SOCIAL_PLATFORMS
      .map((platform) => ({ ...platform, href: topbar.socials?.[platform.key]?.trim() ?? "" }))
      .filter((platform) => platform.href.startsWith("https://") || platform.href.startsWith("http://"));
    return (
      <div
        className={cn("contact-topbar relative isolate w-full overflow-hidden border-b border-black/15", className)}
        style={{ backgroundColor: topBg, color: topText }}
      >
        <div
          className="contact-topbar__inner relative mx-auto w-full max-w-7xl px-3 py-2 sm:px-6 lg:h-10 lg:overflow-visible lg:px-4 lg:py-0"
          style={{ "--tb-sec": secondary, "--tb-sec-text": contrastText(secondary) } as CSSProperties}
        >
        <div className="flex w-full min-w-0 flex-col items-stretch justify-center gap-2 lg:h-full lg:flex-row lg:items-center lg:justify-between lg:gap-4">
          {contact.length > 0 && (
          <div className="contact-topbar__group flex w-full min-w-0 flex-wrap items-center justify-center gap-x-2 gap-y-1 lg:w-auto lg:flex-nowrap lg:justify-start lg:gap-0">
            {contact.map(({ href, label, Icon }) => {
              const content = (
                <>
                  <span className="contact-topbar__icon grid h-6 w-6 shrink-0 place-items-center rounded-full">
                    <Icon className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />
                  </span>
                  <span className="contact-topbar__label min-w-0 text-xs font-semibold leading-5 [overflow-wrap:anywhere] lg:whitespace-nowrap" dir={Icon === Phone || Icon === Mail ? "ltr" : "auto"}>
                    {label}
                  </span>
                </>
              );
              const itemClass = cn(
                "contact-topbar__item inline-flex min-h-9 min-w-0 max-w-full items-center gap-2 px-2 lg:h-8 lg:min-h-0 lg:shrink-0 lg:px-3",
                Icon === MapPin && "contact-topbar__optional-contact",
              );
              const key = `${href ?? "address"}-${label}`;
              return href
                ? <a key={key} href={href} title={label} className={itemClass}>{content}</a>
                : <span key={key} className={itemClass}>{content}</span>;
            })}
          </div>
          )}
          <div className="contact-topbar__mobile-actions hidden shrink-0 lg:hidden">
            {(contact.length > 0 || socialLinks.length > 0 || topbar.message) && (
              <AppDropdownMenu>
                <AppDropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="المزيد من وسائل التواصل"
                    title="المزيد من وسائل التواصل"
                    className="inline-flex h-8 min-w-8 items-center justify-center gap-0.5 rounded-full border border-current/30 px-1.5 text-[10px] font-semibold transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                    {socialLinks.length > 0 && <span>{socialLinks.length}</span>}
                  </button>
                </AppDropdownMenuTrigger>
                <AppDropdownMenuContent
                  align="end"
                  side="bottom"
                  sideOffset={8}
                  className="max-h-[min(70vh,28rem)] w-[min(92vw,22rem)] overflow-y-auto rounded-2xl p-2"
                >
                  {socialLinks.length > 0 && (
                    <>
                      <AppDropdownMenuLabel className="px-3 py-2 text-xs text-muted-foreground">تابعنا</AppDropdownMenuLabel>
                      <div className="grid grid-cols-4 gap-1">
                        {socialLinks.map(({ key, label, href }) => (
                          <AppDropdownMenuItem key={key} asChild className="h-16 cursor-pointer flex-col justify-center gap-1 rounded-xl px-1 text-[10px]">
                            <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} title={label}>
                              <TopbarSocialIcon platform={key} className="h-5 w-5" />
                              <span className="max-w-full truncate">{label}</span>
                            </a>
                          </AppDropdownMenuItem>
                        ))}
                      </div>
                    </>
                  )}
                  {(contact.length > 0 || topbar.message) && <AppDropdownMenuSeparator className="my-2" />}
                  {contact.map(({ href, label, Icon }) => {
                    const item = (
                      <>
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="min-w-0 break-words" dir={Icon === Phone || Icon === Mail ? "ltr" : "auto"}>{label}</span>
                      </>
                    );
                    return href ? (
                      <AppDropdownMenuItem key={`contact-${label}`} asChild className="min-h-10 cursor-pointer gap-2 rounded-lg px-3">
                        <a href={href} title={label}>{item}</a>
                      </AppDropdownMenuItem>
                    ) : (
                      <div key={`contact-${label}`} className="flex items-start gap-2 rounded-lg px-3 py-2 text-sm">
                        {item}
                      </div>
                    );
                  })}
                  {topbar.message && (
                    <div className="flex items-start gap-2 rounded-lg px-3 py-2 text-sm">
                      <Megaphone className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 break-words">{topbar.message}</span>
                    </div>
                  )}
                </AppDropdownMenuContent>
              </AppDropdownMenu>
            )}
          </div>
          <div className="contact-topbar__extras hidden w-full min-w-0 flex-col items-center justify-center gap-2 lg:flex lg:w-auto lg:flex-initial lg:flex-row lg:flex-wrap lg:justify-end lg:gap-3">
            {topbar.message && (
              <div className="contact-topbar__message inline-flex max-w-full items-center justify-center gap-2 px-3 py-1 lg:h-7 lg:px-4 lg:py-0">
                <Megaphone className="contact-topbar__megaphone h-3.5 w-3.5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
                <span className="min-w-0 text-center text-xs font-bold leading-relaxed [overflow-wrap:anywhere] lg:whitespace-nowrap">{topbar.message}</span>
              </div>
            )}
            {socialLinks.length > 0 && (
              <nav className="flex max-w-full flex-wrap items-center justify-center gap-2 lg:shrink-0 lg:justify-start" aria-label="Social media">
                {socialLinks.map(({ key, label, href }) => (
                  <a key={key} href={href} target="_blank" rel="noopener noreferrer" aria-label={label} title={label} className="contact-topbar__social grid h-9 w-9 shrink-0 place-items-center rounded-full lg:h-7 lg:w-7">
                    <TopbarSocialIcon platform={key} className="h-4 w-4" />
                  </a>
                ))}
              </nav>
            )}
            {!contact.length && !topbar.message && !socialLinks.length && <span className="opacity-75">{config.label}</span>}
          </div>
        </div>
        </div>
      </div>
    );
  }

  const isEmpty = items.length === 0;

  const renderTrack = () =>
    Array.from({ length: copies }).flatMap((_, c) =>
      items.map((item) => (
        <NewsChip key={`n-${c}-${item.id}`} item={item} accent={accent} />
      )),
    );

  return (
    <>
      <div
        ref={rootRef}
        className={cn(
          "news-marquee group/marquee relative flex w-full items-stretch overflow-hidden shadow-[0_8px_24px_-10px_rgba(0,0,0,0.4)] transition-[max-height,opacity] duration-300 ease-in-out",
          isBottom &&
            "fixed inset-x-0 bottom-0 z-40 shadow-[0_-8px_24px_-10px_rgba(0,0,0,0.4)]",
          collapsed && "pointer-events-none opacity-0",
          !inView && "news-marquee-paused",
          className,
        )}
        dir="rtl"
        style={{ background: gradient, color: text, maxHeight: collapsed ? 0 : 120 }}
        role="marquee"
        aria-label={config.label || "شريط الأخبار"}
        aria-hidden={collapsed}
      >
        {/* Lit top edge */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-white/25" />

        {/* Leading "live" badge with a mask so chips emerge from under it */}
        <div
          className="absolute inset-y-0 start-0 z-20 flex items-center ps-4 pe-10"
          style={{ background: `linear-gradient(to left, ${bg}, transparent)` }}
        >
          <div
            className="flex items-center gap-2 rounded-full px-3.5 py-1.5 shadow-sm"
            style={{ backgroundColor: accent, color: accentText }}
          >
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-70" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-current" />
            </span>
            <Megaphone className="h-4 w-4" aria-hidden="true" />
            <span className="text-[13px] font-extrabold tracking-wide">
              {config.label}
            </span>
          </div>
        </div>

        {/* Scrolling chips OR empty state */}
        <div ref={viewportRef} className="relative flex-1 overflow-hidden">
          {/* Hidden single-set measurer */}
          <div ref={measureRef} className="pointer-events-none invisible absolute flex w-max" aria-hidden="true">
            {items.map((item) => (
              <NewsChip key={`m-${item.id}`} item={item} accent={accent} />
            ))}
          </div>

          {isEmpty ? (
            <div className="flex h-11 items-center justify-center px-5">
              <span className="text-[13px] font-medium opacity-90">
                لا توجد أخبار حالياً
              </span>
            </div>
          ) : (
            <div
              ref={trackRef}
              className="news-marquee-track flex w-max items-center py-2"
              style={{
                "--marquee-shift": `${shift}px`,
                animationDuration: `${duration}s`,
                animationName:
                  config.direction === "rtl"
                    ? "news-marquee-scroll-rtl"
                    : "news-marquee-scroll",
              } as CSSProperties}
            >
              {renderTrack()}
            </div>
          )}
        </div>

        {/* Exit edge fade */}
        <div
          className="pointer-events-none absolute inset-y-0 end-0 z-10 w-16"
          style={{ background: `linear-gradient(to right, ${darkenHex(bg, 0.04)}, transparent)` }}
        />

        {/* Collapse control */}
        {collapsible && !collapsed && (
          <button
            type="button"
            onClick={() => persistCollapsed(true)}
            aria-label="إخفاء شريط الأخبار"
            className="absolute end-3 top-1/2 z-30 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-white/15 text-white/90 shadow-sm backdrop-blur transition-colors duration-200 hover:bg-white/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <ChevronUp className="h-3.5 w-3.5" strokeWidth={2.25} />
          </button>
        )}
      </div>

      {/* Collapsed re-open handle: slim pull-down chevron tab, in normal flow
          so it sits above the sticky navbar instead of overlapping it */}
      {collapsible && collapsed && (
        <button
          type="button"
          onClick={() => persistCollapsed(false)}
          onPointerDown={onHandlePointerDown}
          onPointerMove={onHandlePointerMove}
          onPointerUp={onHandlePointerUp}
          onPointerCancel={onHandlePointerUp}
          aria-label="إظهار شريط الأخبار"
          className={cn(
            "relative z-[60] mx-auto flex h-6 w-14 cursor-pointer items-center justify-center rounded-b-xl border border-t-0 border-white/25 text-white/90 shadow-[0_4px_16px_rgba(0,0,0,0.2)] outline-none transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing active:scale-95",
            pulling && "translate-y-0.5",
          )}
          style={{ background: gradient, color: text }}
        >
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 drop-shadow-sm transition-transform duration-200",
              pulling && "translate-y-0.5",
            )}
          />
        </button>
      )}
    </>
  );
}
