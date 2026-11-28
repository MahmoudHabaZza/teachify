"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  Facebook,
  Youtube,
  Phone,
  PhoneCall,
  Star,
  Award,
  Clock,
  MessageCircle,
  Gift,
  User,
  Compass,
  Layers3,
  MapPin,
} from "lucide-react";
import { usePublicHero } from "@/features/homepage/hero/hooks";
import type { HeroSettings } from "@/features/homepage/hero/types";
import { useActiveTenant } from "@/hooks/useActiveTenant";
import { toAbsoluteAssetUrl } from "@/lib/url";

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}

function PhoneIconWithTooltip({ social, icons }: { social: import("@/features/homepage/hero/types").HeroSocialLinks | undefined; icons: import("@/features/homepage/hero/types").HeroIcons | undefined }) {
  return (
    <div className="absolute z-10" style={{ left: "50%", top: "50%", transform: "translate(calc(-50% - 208px), calc(-50% + 56px))" }}>
      <div className="home-enter-pop relative flex flex-col items-center group/phone" style={{ animationDelay: "0.45s" }}>
        <div className="flex flex-col items-center">
          <div
            className="hero-icon-ring flex h-12 w-12 items-center justify-center rounded-full transition-all duration-300 hover:scale-110 cursor-pointer"
            style={{ backgroundColor: "var(--brand-secondary)", "--icon-ring-color": "var(--brand-secondary)" } as CSSProperties}
          >
            <Phone className="h-5 w-5 text-[var(--brand-secondary-contrast)]" />
          </div>
          <span className="mt-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-bold text-[var(--brand-secondary-contrast)] shadow-md transition-all duration-300 group-hover/phone:bg-[var(--brand-secondary)]" style={{ backgroundColor: "var(--brand-secondary)" }}>
            {icons?.phone?.label || "رقم الهاتف"}
          </span>
        </div>
        <div
          className="pointer-events-none absolute top-full mt-3 min-w-[220px] overflow-hidden rounded-2xl border border-white/20 bg-white/95 shadow-2xl backdrop-blur-xl opacity-0 invisible translate-y-2 scale-95 transition-all duration-200 ease-out group-hover/phone:pointer-events-auto group-hover/phone:visible group-hover/phone:translate-y-0 group-hover/phone:opacity-100 group-hover/phone:scale-100"
          style={{ direction: "rtl", boxShadow: "0 20px 60px rgba(0,0,0,0.25), 0 0 0 1px rgba(255,255,255,0.1)" }}
        >
          <a href={social?.phone ? `tel:${social.phone}` : "#"} className="group flex items-center gap-3 px-4 py-3 transition-all duration-200 hover:bg-gradient-to-l hover:from-amber-50 hover:to-orange-50">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-secondary)] transition-transform duration-200 group-hover:scale-110">
              <PhoneCall className="h-5 w-5 text-[var(--brand-secondary-contrast)]" />
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-bold text-gray-800">اتصل بنا</span>
              <span className="text-[11px] text-gray-500">دعم فني مباشر</span>
            </div>
          </a>
          <div className="mx-4 h-px bg-gradient-to-l from-transparent via-gray-200 to-transparent" />
          <a href={social?.whatsapp ? `https://wa.me/${social.whatsapp.replace(/[^0-9]/g, "")}` : social?.phone ? `https://wa.me/${social.phone.replace(/[^0-9]/g, "")}` : "#"} target="_blank" rel="noopener noreferrer" className="group flex items-center gap-3 px-4 py-3 transition-all duration-200 hover:bg-gradient-to-l hover:from-green-50 hover:to-emerald-50">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-green-500/10 transition-transform duration-200 group-hover:scale-110">
              <WhatsAppIcon className="h-5 w-5 text-green-600" />
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-bold text-gray-800">محادثة واتساب</span>
              <span className="text-[11px] text-gray-500">راسلنا على الواتساب</span>
            </div>
          </a>
        </div>
      </div>
    </div>
  );
}

const neutralDeco = "#c9ae8f";

function ShapeElement({ shape, size, color }: { shape: "circle" | "diamond" | "square"; size: number; color: string }) {
  if (shape === "circle") {
    return <div className="rounded-full" style={{ width: size, height: size, backgroundColor: color }} />;
  }
  if (shape === "diamond") {
    return <div style={{ width: size, height: size, backgroundColor: color, transform: "rotate(45deg)" }} />;
  }
  return <div className="rounded-sm" style={{ width: size, height: size, backgroundColor: color }} />;
}

/* ─────────────────────────────────────────────────────────────────────────
   Background decorations.

   Renders two layers:
   - desktop (hidden md:block): the richer background, but reduced by ~70%
     compared to the previous 95-element version. Only the 4 blurred orbs
     keep a slow continuous animation — everything else is static.
   - mobile (md:hidden): a simplified background with a handful of static
     accents and zero animations.
   ───────────────────────────────────────────────────────────────────────── */
const DESKTOP_SHAPES = [
  { x: "18%", y: "12%", size: 14, color: neutralDeco, shape: "circle" as const },
  { x: "78%", y: "25%", size: 12, color: neutralDeco, shape: "diamond" as const },
  { x: "22%", y: "78%", size: 12, color: neutralDeco, shape: "diamond" as const },
  { x: "75%", y: "85%", size: 14, color: neutralDeco, shape: "square" as const },
];

const DESKTOP_MATH = [
  { char: "π", x: "8%", y: "15%", size: 28, rotate: -12 },
  { char: "∑", x: "90%", y: "70%", size: 26, rotate: 15 },
  { char: "√", x: "15%", y: "85%", size: 22, rotate: -20 },
  { char: "∞", x: "3%", y: "40%", size: 20, rotate: 10 },
  { char: "Δ", x: "82%", y: "18%", size: 18, rotate: -8 },
  { char: "±", x: "70%", y: "45%", size: 16, rotate: 22 },
  { char: "∫", x: "5%", y: "62%", size: 24, rotate: -15 },
  { char: "θ", x: "92%", y: "42%", size: 18, rotate: 10 },
  { char: "λ", x: "45%", y: "8%", size: 16, rotate: -18 },
  { char: "φ", x: "60%", y: "92%", size: 14, rotate: 12 },
  { char: "Ω", x: "25%", y: "5%", size: 18, rotate: -5 },
  { char: "α", x: "75%", y: "60%", size: 15, rotate: 20 },
  { char: "β", x: "35%", y: "95%", size: 14, rotate: -10 },
  { char: "γ", x: "88%", y: "88%", size: 16, rotate: 8 },
  { char: "μ", x: "12%", y: "48%", size: 15, rotate: -25 },
  { char: "σ", x: "55%", y: "75%", size: 14, rotate: 15 },
  { char: "ω", x: "38%", y: "12%", size: 16, rotate: -8 },
  { char: "ε", x: "65%", y: "30%", size: 13, rotate: 18 },
  { char: "η", x: "20%", y: "68%", size: 14, rotate: -12 },
  { char: "π", x: "48%", y: "55%", size: 20, rotate: 5 },
];

const DESKTOP_ARABIC = [
  { char: "أ", x: "8%", y: "15%", size: 32, rotate: -12 },
  { char: "ب", x: "90%", y: "70%", size: 30, rotate: 15 },
  { char: "ت", x: "15%", y: "85%", size: 28, rotate: -20 },
  { char: "ث", x: "3%", y: "40%", size: 26, rotate: 10 },
  { char: "ج", x: "82%", y: "18%", size: 24, rotate: -8 },
  { char: "ح", x: "70%", y: "45%", size: 22, rotate: 22 },
  { char: "خ", x: "5%", y: "62%", size: 28, rotate: -15 },
  { char: "د", x: "92%", y: "42%", size: 22, rotate: 10 },
  { char: "ذ", x: "45%", y: "8%", size: 20, rotate: -18 },
  { char: "ر", x: "60%", y: "92%", size: 20, rotate: 12 },
  { char: "ز", x: "25%", y: "5%", size: 22, rotate: -5 },
  { char: "س", x: "75%", y: "60%", size: 26, rotate: 20 },
  { char: "ش", x: "35%", y: "95%", size: 24, rotate: -10 },
  { char: "ص", x: "88%", y: "88%", size: 22, rotate: 8 },
  { char: "ض", x: "12%", y: "48%", size: 20, rotate: -25 },
  { char: "ط", x: "55%", y: "75%", size: 22, rotate: 15 },
  { char: "ظ", x: "38%", y: "12%", size: 20, rotate: -8 },
  { char: "ع", x: "65%", y: "30%", size: 24, rotate: 18 },
  { char: "غ", x: "20%", y: "68%", size: 22, rotate: -12 },
  { char: "ف", x: "48%", y: "55%", size: 26, rotate: 5 },
];

const DESKTOP_ENGLISH = [
  { char: "A", x: "8%", y: "15%", size: 30, rotate: -12 },
  { char: "B", x: "90%", y: "70%", size: 28, rotate: 15 },
  { char: "C", x: "15%", y: "85%", size: 26, rotate: -20 },
  { char: "D", x: "3%", y: "40%", size: 24, rotate: 10 },
  { char: "E", x: "82%", y: "18%", size: 22, rotate: -8 },
  { char: "F", x: "70%", y: "45%", size: 20, rotate: 22 },
  { char: "G", x: "5%", y: "62%", size: 26, rotate: -15 },
  { char: "H", x: "92%", y: "42%", size: 20, rotate: 10 },
  { char: "I", x: "45%", y: "8%", size: 18, rotate: -18 },
  { char: "J", x: "60%", y: "92%", size: 18, rotate: 12 },
  { char: "K", x: "25%", y: "5%", size: 20, rotate: -5 },
  { char: "L", x: "75%", y: "60%", size: 22, rotate: 20 },
  { char: "M", x: "35%", y: "95%", size: 22, rotate: -10 },
  { char: "N", x: "88%", y: "88%", size: 20, rotate: 8 },
  { char: "O", x: "12%", y: "48%", size: 18, rotate: -25 },
  { char: "P", x: "55%", y: "75%", size: 20, rotate: 15 },
  { char: "Q", x: "38%", y: "12%", size: 18, rotate: -8 },
  { char: "R", x: "65%", y: "30%", size: 22, rotate: 18 },
  { char: "S", x: "20%", y: "68%", size: 20, rotate: -12 },
  { char: "T", x: "48%", y: "55%", size: 24, rotate: 5 },
];

// The geomatics style renders its own cartographic scene in GisBackdrop.
const DESKTOP_GEOMATICS: { char: string; x: string; y: string; size: number; rotate: number }[] = [];

const DESKTOP_DOTS = [
  { x: "14%", y: "22%", size: 5, color: neutralDeco },
  { x: "86%", y: "20%", size: 6, color: neutralDeco },
  { x: "10%", y: "58%", size: 5, color: neutralDeco },
  { x: "90%", y: "55%", size: 5, color: neutralDeco },
  { x: "20%", y: "90%", size: 6, color: neutralDeco },
  { x: "78%", y: "88%", size: 5, color: neutralDeco },
];

const DESKTOP_STARS = [
  { x: "12%", y: "10%", size: 14, color: neutralDeco },
  { x: "85%", y: "8%", size: 12, color: neutralDeco },
];

const DESKTOP_PLUS = [
  { x: "20%", y: "15%", size: 10, rotate: 0 },
  { x: "62%", y: "88%", size: 9, rotate: -10 },
];

const MOBILE_DECOR = {
  dots: [
    { x: "12%", y: "24%", size: 5, color: neutralDeco },
    { x: "86%", y: "18%", size: 6, color: neutralDeco },
    { x: "8%", y: "70%", size: 5, color: neutralDeco },
  ],
  shapes: [
    { x: "78%", y: "25%", size: 10, color: neutralDeco, shape: "diamond" as const },
    { x: "16%", y: "80%", size: 12, color: neutralDeco, shape: "circle" as const },
  ],
  math: [
    { char: "π", x: "88%", y: "68%", size: 22, rotate: 8 },
    { char: "∑", x: "10%", y: "30%", size: 18, rotate: -12 },
    { char: "∞", x: "50%", y: "90%", size: 16, rotate: 15 },
    { char: "√", x: "75%", y: "15%", size: 14, rotate: -8 },
  ],
  arabic: [
    { char: "أ", x: "88%", y: "68%", size: 24, rotate: 8 },
    { char: "ب", x: "10%", y: "30%", size: 20, rotate: -12 },
    { char: "ت", x: "50%", y: "90%", size: 18, rotate: 15 },
    { char: "ث", x: "75%", y: "15%", size: 16, rotate: -8 },
  ],
  english: [
    { char: "A", x: "88%", y: "68%", size: 22, rotate: 8 },
    { char: "B", x: "10%", y: "30%", size: 18, rotate: -12 },
    { char: "C", x: "50%", y: "90%", size: 16, rotate: 15 },
    { char: "D", x: "75%", y: "15%", size: 14, rotate: -8 },
  ],
  geomatics: [] as { char: string; x: string; y: string; size: number; rotate: number }[],
};

/** Cartographic frame around the teacher photo: map details live on the edges. */
function GisBackdrop() {
  return (
    <div className="gis-backdrop absolute inset-0 overflow-hidden" aria-hidden="true">
      <div className="gis-stage">
        <div className="gis-scene">
          <svg className="gis-art" viewBox="0 0 1200 720" preserveAspectRatio="xMidYMid slice">
            <defs>
              <pattern id="gis-grid" width="44" height="44" patternUnits="userSpaceOnUse" patternTransform="rotate(-25)">
                <path d="M 44 0 L 0 0 0 44" fill="none" stroke="var(--brand-secondary)" strokeOpacity="0.22" strokeWidth="1" />
              </pattern>
              <clipPath id="gis-plate-clip">
                <polygon points="90,380 600,140 1110,380 600,640" />
              </clipPath>
            </defs>

            <ellipse className="gis-ground-shadow" cx="600" cy="660" rx="455" ry="72" />

            {/* Wide extruded map plate behind the circular photo */}
            <g className="gis-slab">
              <polygon className="gis-face gis-face--left" points="90,380 600,640 600,684 90,424" />
              <polygon className="gis-face gis-face--right" points="600,640 1110,380 1110,424 600,684" />
              <polygon className="gis-top" points="90,380 600,140 1110,380 600,640" />
              <polygon className="gis-top-edge" points="90,380 600,140 1110,380 600,640" />
            </g>

            {/* Shared map surface: grid, parcels, roads, contours */}
            <g clipPath="url(#gis-plate-clip)">
              <rect x="80" y="130" width="1040" height="530" fill="url(#gis-grid)" />

              <g className="gis-blocks">
                <polygon points="155,390 230,354 288,382 213,418" />
                <polygon points="250,490 325,454 383,482 308,518" />
                <polygon points="895,385 970,349 1028,377 953,413" />
                <polygon points="820,490 895,454 953,482 878,518" />
                <polygon points="430,205 505,169 563,197 488,233" />
                <polygon points="665,205 740,169 798,197 723,233" />
              </g>

              <path className="gis-river" d="M 90 440 C 280 360 390 430 600 330 S 920 250 1120 350" />
              <path className="gis-road gis-road--minor" d="M 360 150 C 410 280 380 350 470 610" />
              <path className="gis-road gis-road--minor" d="M 830 150 C 780 280 820 360 730 610" />
              <path className="gis-road gis-road--major" d="M 100 520 C 300 450 420 490 600 400 S 900 310 1110 400" />

              <g className="gis-contours">
                <path d="M 110 330 C 250 280 350 340 500 290 S 780 230 1090 300" />
                <path d="M 110 470 C 260 420 370 480 520 430 S 800 370 1090 430" />
                <path d="M 160 560 C 300 510 410 565 560 515 S 840 455 1060 505" />
              </g>

              <rect className="gis-scan-band" x="70" y="120" width="1060" height="90" />
            </g>

            {/* Terrain stacks on both sides of the photo */}
            <g className="gis-layer gis-layer--low">
              <polygon className="gis-layer-side" points="220,400 360,475 360,497 220,422" />
              <polygon className="gis-layer-side gis-layer-side--right" points="360,475 560,380 560,402 360,497" />
              <polygon className="gis-layer-top gis-layer-top--low" points="220,400 420,310 560,380 360,475" />
              <polygon className="gis-layer-side" points="640,380 850,480 850,502 640,402" />
              <polygon className="gis-layer-side gis-layer-side--right" points="850,480 990,400 990,422 850,502" />
              <polygon className="gis-layer-top gis-layer-top--low" points="640,380 780,310 990,400 850,480" />
            </g>

            <g className="gis-layer gis-layer--mid">
              <polygon className="gis-layer-side" points="285,385 375,430 375,446 285,401" />
              <polygon className="gis-layer-side gis-layer-side--right" points="375,430 505,368 505,384 375,446" />
              <polygon className="gis-layer-top gis-layer-top--mid" points="285,385 415,325 505,368 375,430" />
              <polygon className="gis-layer-side" points="700,365 825,430 825,446 700,381" />
              <polygon className="gis-layer-side gis-layer-side--right" points="825,430 935,375 935,391 825,446" />
              <polygon className="gis-layer-top gis-layer-top--mid" points="700,365 810,315 935,375 825,430" />
            </g>

            <g className="gis-layer gis-layer--high">
              <polygon className="gis-layer-side" points="500,545 600,600 600,614 500,559" />
              <polygon className="gis-layer-side gis-layer-side--right" points="600,600 700,545 700,559 600,614" />
              <polygon className="gis-layer-top gis-layer-top--high" points="500,545 600,495 700,545 600,600" />
            </g>

            {/* Survey control points near both edges */}
            <g className="gis-survey" style={{ color: "var(--brand-secondary)" }}>
              <circle cx="240" cy="520" r="15" fill="none" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.5" />
              <circle cx="240" cy="520" r="4" fill="currentColor" />
              <path d="M 240 493 v -12 M 240 547 v 12 M 213 520 h -12 M 267 520 h 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <circle cx="960" cy="520" r="15" fill="none" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.5" />
              <circle cx="960" cy="520" r="4" fill="currentColor" />
              <path d="M 960 493 v -12 M 960 547 v 12 M 933 520 h -12 M 987 520 h 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </g>

            {/* Two raised location pins, one on each side. The wrappers let
                mobile push them outward without replacing the SVG transforms. */}
            <g className="gis-pin-shift gis-pin-shift--left">
              <ellipse className="gis-pin-shadow" cx="300" cy="350" rx="22" ry="9" />
              <g transform="translate(300 255) scale(0.9)">
                <g className="gis-pin">
                  <path
                    className="gis-pin-body"
                    d="M 0 -52 C -28 -52 -50 -30 -50 -2 C -50 30 0 70 0 70 C 0 70 50 30 50 -2 C 50 -30 28 -52 0 -52 Z"
                  />
                  <circle className="gis-pin-hole" cx="0" cy="-2" r="16" />
                </g>
              </g>
            </g>
            <g className="gis-pin-shift gis-pin-shift--right">
              <ellipse className="gis-pin-shadow gis-pin-shadow--right" cx="900" cy="350" rx="22" ry="9" />
              <g transform="translate(900 255) scale(0.9)">
                <g className="gis-pin gis-pin--right">
                  <path
                    className="gis-pin-body"
                    d="M 0 -52 C -28 -52 -50 -30 -50 -2 C -50 30 0 70 0 70 C 0 70 50 30 50 -2 C 50 -30 28 -52 0 -52 Z"
                  />
                  <circle className="gis-pin-hole" cx="0" cy="-2" r="16" />
                </g>
              </g>
            </g>
          </svg>

          <span className="gis-title">GIS</span>
          <span className="gis-coord gis-coord--top">31°12′N · 29°55′E</span>
          <span className="gis-coord gis-coord--bottom">EPSG:3857 · 1:25K</span>
          <span className="gis-scale" />

          <div className="gis-hud gis-hud--pin">
            <span className="gis-hud__icon"><MapPin className="h-3.5 w-3.5" /></span>
            <span className="gis-hud__label">موقع</span>
          </div>
          <div className="gis-hud gis-hud--layers">
            <span className="gis-hud__icon"><Layers3 className="h-3.5 w-3.5" /></span>
            <span className="gis-hud__label">طبقات</span>
          </div>
          <div className="gis-hud gis-hud--compass">
            <span className="gis-hud__icon"><Compass className="h-3.5 w-3.5" /></span>
            <span className="gis-hud__label">N</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function HeroBackground({ bgStyle }: { bgStyle: "math" | "arabic" | "english" | "geomatics" }) {
  const desktopSymbols =
    bgStyle === "arabic"
      ? DESKTOP_ARABIC
      : bgStyle === "english"
        ? DESKTOP_ENGLISH
        : bgStyle === "geomatics"
          ? DESKTOP_GEOMATICS
          : DESKTOP_MATH;
  const mobileSymbols = MOBILE_DECOR[bgStyle] || MOBILE_DECOR.math;

  return (
    <>
      {bgStyle === "geomatics" && <GisBackdrop />}

      {/* Desktop — richer background, heavily reduced element count */}
      <div className="pointer-events-none absolute inset-0 hidden overflow-hidden md:block" aria-hidden="true">
        {/* Static geometric shapes */}
        {DESKTOP_SHAPES.map((s, i) => (
          <div key={`shape-${i}`} className="hero-decoration absolute" style={{ left: s.x, top: s.y }}>
            <ShapeElement shape={s.shape} size={s.size} color={s.color} />
          </div>
        ))}

        {/* Static symbols */}
        {desktopSymbols.map((m, i) => (
          <span
            key={`math-${i}`}
            className="hero-symbol absolute select-none font-bold"
            style={{
              left: m.x,
              top: m.y,
              fontSize: m.size,
              transform: `rotate(${m.rotate}deg)`,
              fontFamily: bgStyle === "arabic" ? "'Noto Kufi Arabic', 'Noto Sans Arabic', sans-serif" : bgStyle === "english" ? "'Inter', 'Segoe UI', sans-serif" : bgStyle === "geomatics" ? "ui-monospace, 'SFMono-Regular', Menlo, monospace" : "'Georgia', serif",
            }}
          >
            {m.char}
          </span>
        ))}

        {/* Static dots */}
        {DESKTOP_DOTS.map((d, i) => (
          <div
            key={`dot-${i}`}
            className="hero-decoration absolute rounded-full"
            style={{
              left: d.x,
              top: d.y,
              width: d.size,
              height: d.size,
              backgroundColor: d.color,
            }}
          />
        ))}

        {/* Static curved lines */}
        <svg className="absolute inset-0 h-full w-full" aria-hidden="true">
          <path
            d="M 0 200 Q 200 100 400 180 T 800 160"
            fill="none"
            className="hero-background-line-primary"
            strokeWidth="1.5"
            strokeDasharray="8 12"
          />
          <path
            d="M 200 0 Q 150 180 350 280 T 700 500"
            fill="none"
            className="hero-background-line-secondary"
            strokeWidth="1.2"
            strokeDasharray="4 8"
          />
        </svg>

        {/* Static stars */}
        {DESKTOP_STARS.map((s, i) => (
          <div key={`star-${i}`} className="hero-decoration hero-star absolute" style={{ left: s.x, top: s.y }}>
            <svg width={s.size} height={s.size} viewBox="0 0 16 16">
              <path d="M8 0 L9.5 6.5 L16 8 L9.5 9.5 L8 16 L6.5 9.5 L0 8 L6.5 6.5 Z" style={{ fill: s.color }} />
            </svg>
          </div>
        ))}

        {/* Static plus marks */}
        {DESKTOP_PLUS.map((p, i) => (
          <div key={`plus-${i}`} className="hero-decoration hero-plus absolute" style={{ left: p.x, top: p.y, transform: `rotate(${p.rotate}deg)` }}>
            <svg width={p.size} height={p.size} viewBox="0 0 10 10">
              <line x1="5" y1="0" x2="5" y2="10" style={{ stroke: neutralDeco }} strokeWidth="1.2" />
              <line x1="0" y1="5" x2="10" y2="5" style={{ stroke: neutralDeco }} strokeWidth="1.2" />
            </svg>
          </div>
        ))}
      </div>

      {/* Mobile — simplified background, fully static */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden md:hidden" aria-hidden="true">
        {MOBILE_DECOR.dots.map((d, i) => (
          <div
            key={`dot-${i}`}
            className="hero-decoration absolute rounded-full"
            style={{
              left: d.x,
              top: d.y,
              width: d.size,
              height: d.size,
              backgroundColor: d.color,
            }}
          />
        ))}
        {MOBILE_DECOR.shapes.map((s, i) => (
          <div key={`shape-${i}`} className="hero-decoration absolute" style={{ left: s.x, top: s.y }}>
            <ShapeElement shape={s.shape} size={s.size} color={s.color} />
          </div>
        ))}
        {mobileSymbols.map((m, i) => (
          <span
            key={`math-${i}`}
            className="hero-symbol absolute select-none font-bold"
            style={{
              left: m.x,
              top: m.y,
              fontSize: m.size,
              transform: `rotate(${m.rotate}deg)`,
              fontFamily: bgStyle === "arabic" ? "'Noto Kufi Arabic', 'Noto Sans Arabic', sans-serif" : bgStyle === "english" ? "'Inter', 'Segoe UI', sans-serif" : bgStyle === "geomatics" ? "ui-monospace, 'SFMono-Regular', Menlo, monospace" : "'Georgia', serif",
            }}
          >
            {m.char}
          </span>
        ))}
      </div>
    </>
  );
}

function HeroTeacherPhoto({ imageUrl, alt }: { imageUrl: string | null; alt: string }) {
  const [stage, setStage] = useState<"direct" | "optimized" | "fallback">("direct");

  if (!imageUrl || stage === "fallback") {
    return (
      <div className="flex h-full w-full items-center justify-center bg-white/10">
        <User className="h-24 w-24 text-white/25" />
      </div>
    );
  }

  const src =
    stage === "direct"
      ? imageUrl
      : `/_next/image?url=${encodeURIComponent(imageUrl)}&w=640&q=80`;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading="eager"
      fetchPriority="high"
      decoding="async"
      className="h-full w-full object-cover"
      onError={() => setStage(stage === "direct" ? "optimized" : "fallback")}
    />
  );
}

export function HeroSection({
  initialHero,
}: {
  initialHero?: HeroSettings | null;
}) {
  const { data: fetchedHero } = usePublicHero();
  const hero = fetchedHero ?? initialHero ?? null;
  const { tenant } = useActiveTenant();
  const tenantName = tenant?.name ?? "";

  const sectionRef = useRef<HTMLElement>(null);
  const [heroOffscreen, setHeroOffscreen] = useState(false);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const observer = new IntersectionObserver(
      ([entry]) => setHeroOffscreen(!(entry?.isIntersecting ?? true)),
      { rootMargin: "200px 0px" },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  const title = hero?.title || `مرحباً بكم في ${tenantName}`;
  const social = hero?.socialLinks;
  const icons = hero?.icons;
  const bgStyle = hero?.bgStyle || "math";

  const heroImage = toAbsoluteAssetUrl(hero?.teacherImage);
  const heroName = hero?.teacherName || "المعلم";

  if (hero && !hero.isActive) return null;

  return (
    <section
      ref={sectionRef}
      className={`hero-section relative w-full overflow-hidden${heroOffscreen ? " hero-anim-paused" : ""}`}
      dir="rtl"
      style={{ minHeight: 620 }}
    >
      {/* ── Background ── */}
      <div className="hero-backdrop absolute inset-0" />
      <HeroBackground bgStyle={bgStyle} />

      {/* ── Content ── */}
      <div className="relative z-10 mx-auto flex flex-col items-center px-4 pt-2 pb-12 sm:pt-4 sm:pb-20 lg:pt-4 lg:pb-24">

        {/* ── Title ── */}
        <h1
          className="home-enter-up mb-4 max-w-none text-center text-[clamp(1.25rem,5.2vw,2.75rem)] font-extrabold leading-tight tracking-tight whitespace-nowrap sm:mb-5 lg:leading-[1.3]"
          style={{ fontFamily: "var(--font-sans)" }}
        >
          {(() => {
            const fullTitle = title;
            const parts = fullTitle.split(/ في | إلى /);
            if (parts.length >= 2) {
              const separator = fullTitle.includes(" في ") ? " في " : " إلى ";
              const rest = parts.slice(1).join(separator);
              return (
                <>
                  <span style={{ color: "var(--brand-primary)" }}>{parts[0] + separator}</span>
                  {rest && <span style={{ color: "var(--brand-secondary)" }}>{" "}{rest}</span>}
                </>
              );
            }
            return <span style={{ color: "var(--brand-primary)" }}>{fullTitle}</span>;
          })()}
        </h1>

        {hero?.subtitle && (
          <p
            className="home-enter-up mb-4 max-w-2xl text-center text-3xl font-bold leading-snug tracking-tight text-[var(--brand-secondary)] sm:mb-6 sm:text-4xl lg:text-[2.75rem] lg:leading-[1.3]"
            style={{ fontFamily: "var(--font-sans)", animationDelay: "0.15s" }}
          >
            {hero.subtitle}
          </p>
        )}

        {/* ── Profile circle: compact on phones/tablets, 340×340 on desktop ── */}
          <div className="home-enter-pop-soft relative mx-auto mt-[84px] h-[240px] w-[240px] max-w-full sm:mt-6 lg:h-[340px] lg:w-[340px]" style={{ animationDelay: "0.25s" }}>
          {/* Profile image */}
          <div className="hero-avatar-ring absolute inset-0 overflow-hidden rounded-full border-4 border-[color:var(--brand-secondary)] shadow-2xl">
            <HeroTeacherPhoto
              key={heroImage ?? "empty"}
              imageUrl={heroImage}
              alt={heroName}
            />
          </div>

          {/* ── Desktop orbiting icons ── */}
          <div className="hidden lg:block">
          {/* ── Icon 1: الهدايا — 15° ── */}
          {icons?.gifts?.visible !== false && (
          <div
            className="absolute z-10"
            style={{ left: "50%", top: "50%", transform: "translate(calc(-50% + 208px), calc(-50% + 56px))" }}
          >
            <div
              className="home-enter-pop flex flex-col items-center"
              style={{ animationDelay: "0.3s" }}
            >
              <div className="hero-icon-ring flex h-12 w-12 items-center justify-center rounded-full transition-all duration-300 hover:scale-110 cursor-pointer" style={{ backgroundColor: "var(--brand-primary)", "--icon-ring-color": "var(--brand-primary)" } as CSSProperties}>
                <Gift className="h-5 w-5 text-[var(--brand-primary-contrast)]" />
              </div>
              <span className="mt-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-bold text-[var(--brand-primary-contrast)] shadow-md" style={{ backgroundColor: "var(--brand-primary)" }}>
                {icons?.gifts?.label || "الهدايا"}
              </span>
            </div>
          </div>
          )}

          {/* ── Icon 2: فيس بوك — 45° ── */}
          {icons?.facebook?.visible !== false && (
          <div
            className="absolute z-10"
            style={{ left: "50%", top: "50%", transform: "translate(calc(-50% + 152px), calc(-50% + 152px))" }}
          >
            <div
              className="home-enter-pop flex flex-col items-center"
              style={{ animationDelay: "0.36s" }}
            >
              <a href={social?.facebook || "#"} target="_blank" rel="noopener noreferrer" className="flex flex-col items-center">
                <div className="hero-icon-ring flex h-12 w-12 items-center justify-center rounded-full transition-all duration-300 hover:scale-110 cursor-pointer" style={{ backgroundColor: "var(--brand-secondary)", "--icon-ring-color": "var(--brand-secondary)" } as CSSProperties}>
                  <Facebook className="h-5 w-5 text-[var(--brand-secondary-contrast)]" />
                </div>
                <span className="mt-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-bold text-[var(--brand-secondary-contrast)] shadow-md" style={{ backgroundColor: "var(--brand-secondary)" }}>
                  {icons?.facebook?.label || "فيس بوك"}
                </span>
              </a>
            </div>
          </div>
          )}

          {/* ── Icon 3: محادثة مباشرة — 75° ── */}
          {icons?.chat?.visible !== false && (
          <div
            className="absolute z-10"
            style={{ left: "50%", top: "50%", transform: "translate(calc(-50% + 56px), calc(-50% + 208px))" }}
          >
            <div
              className="home-enter-pop flex flex-col items-center"
              style={{ animationDelay: "0.42s" }}
            >
              <div className="hero-icon-ring flex h-12 w-12 items-center justify-center rounded-full transition-all duration-300 hover:scale-110 cursor-pointer" style={{ backgroundColor: "var(--brand-primary)", "--icon-ring-color": "var(--brand-primary)" } as CSSProperties}>
                <MessageCircle className="h-5 w-5 text-[var(--brand-primary-contrast)]" />
              </div>
              <span className="mt-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-bold text-[var(--brand-primary-contrast)] shadow-md" style={{ backgroundColor: "var(--brand-primary)" }}>
                {icons?.chat?.label || "محادثة مباشرة"}
              </span>
            </div>
          </div>
          )}

          {/* ── Icon 4: يوتيوب — 105° ── */}
          {icons?.youtube?.visible !== false && (
          <div
            className="absolute z-10"
            style={{ left: "50%", top: "50%", transform: "translate(calc(-50% - 56px), calc(-50% + 208px))" }}
          >
            <div
              className="home-enter-pop flex flex-col items-center"
              style={{ animationDelay: "0.48s" }}
            >
              <a href={social?.youtube || "#"} target="_blank" rel="noopener noreferrer" className="flex flex-col items-center">
                <div className="hero-icon-ring flex h-12 w-12 items-center justify-center rounded-full transition-all duration-300 hover:scale-110 cursor-pointer" style={{ backgroundColor: "var(--brand-secondary)", "--icon-ring-color": "var(--brand-secondary)" } as CSSProperties}>
                  <Youtube className="h-5 w-5 text-[var(--brand-secondary-contrast)]" />
                </div>
                <span className="mt-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-bold text-[var(--brand-secondary-contrast)] shadow-md" style={{ backgroundColor: "var(--brand-secondary)" }}>
                  {icons?.youtube?.label || "يوتيوب"}
                </span>
              </a>
            </div>
          </div>
          )}

          {/* ── Icon 5: أفضل الطلاب — 135° ── */}
          {icons?.bestStudents?.visible !== false && (
          <div
            className="absolute z-10"
            style={{ left: "50%", top: "50%", transform: "translate(calc(-50% - 152px), calc(-50% + 152px))" }}
          >
            <div
              className="home-enter-pop flex flex-col items-center"
              style={{ animationDelay: "0.54s" }}
            >
              <div className="hero-icon-ring flex h-12 w-12 items-center justify-center rounded-full transition-all duration-300 hover:scale-110 cursor-pointer" style={{ backgroundColor: "var(--brand-primary)", "--icon-ring-color": "var(--brand-primary)" } as CSSProperties}>
                <Star className="h-5 w-5 text-[var(--brand-primary-contrast)]" />
              </div>
              <span className="mt-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-bold text-[var(--brand-primary-contrast)] shadow-md" style={{ backgroundColor: "var(--brand-primary)" }}>
                {icons?.bestStudents?.label || "أفضل الطلاب"}
              </span>
            </div>
          </div>
          )}

          {/* ── Icon 6: رقم الهاتف — 165° ── */}
          {icons?.phone?.visible !== false && <PhoneIconWithTooltip social={social} icons={icons} />}
          </div>
         </div>

        {/* ── Badge pills: mobile sits under the profile image (one right, one left); desktop floats in the corners ── */}
        {(hero?.badge2Text || hero?.badge1Text) && (
          <div className="mt-4 flex w-full items-center justify-between gap-3 sm:contents">
            {hero?.badge2Text && (
              <div className="home-enter-badge-top z-20 sm:absolute sm:top-4 sm:start-4 lg:top-5 lg:start-6" style={{ animationDelay: "0.1s" }}>
                <div
                  className="hero-badge-pill glass-touch-solid group flex items-center gap-2 rounded-2xl border px-3 py-2 text-[11px] font-bold shadow-lg backdrop-blur-md transition-all duration-300 hover:scale-105 hover:shadow-xl sm:px-4 sm:py-2.5 sm:text-xs"
                >
                  <div
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl sm:h-8 sm:w-8"
                    style={{
                      background: "var(--brand-secondary)",
                      boxShadow: "0 4px 12px rgba(0,0,0,0.25)",
                    }}
                  >
                    <Clock className="h-3.5 w-3.5 text-white sm:h-4 sm:w-4" />
                  </div>
                  <span style={{ color: "var(--brand-secondary)" }}>{hero.badge2Text}</span>
                </div>
              </div>
            )}

            {hero?.badge1Text && (
              <div className="home-enter-badge-bottom z-20 sm:absolute sm:bottom-4 sm:end-4 lg:bottom-5 lg:end-6" style={{ animationDelay: "0.2s" }}>
                <div
                  className="hero-badge-pill glass-touch-solid group flex items-center gap-2 rounded-2xl border px-3 py-2 text-[11px] font-bold shadow-lg backdrop-blur-md transition-all duration-300 hover:scale-105 hover:shadow-xl sm:px-4 sm:py-2.5 sm:text-xs"
                >
                  <div
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl sm:h-8 sm:w-8"
                    style={{
                      background: "var(--brand-primary)",
                      boxShadow: "0 4px 12px rgba(0,0,0,0.25)",
                    }}
                  >
                    <Award className="h-3.5 w-3.5 text-white sm:h-4 sm:w-4" />
                  </div>
                  <span style={{ color: "var(--brand-primary)" }}>{hero.badge1Text}</span>
                </div>
              </div>
            )}
          </div>
        )}
        </div>

     </section>
  );
}
