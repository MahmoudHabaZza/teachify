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

/** Geodetic globe framed by contour survey tiles around the teacher photo. */
function GisBackdrop() {
  return (
    <div className="gis-backdrop absolute inset-0 overflow-hidden" aria-hidden="true">
      <div className="gis-stage">
        <div className="gis-scene">
          <svg className="gis-art" viewBox="0 0 1200 720" preserveAspectRatio="xMidYMid slice">
            <defs>
              <clipPath id="gis-sphere-clip">
                <circle cx="600" cy="350" r="286" />
              </clipPath>
              <clipPath id="gis-tile-left-clip">
                <polygon points="55,430 205,346 355,424 205,508" />
              </clipPath>
              <clipPath id="gis-tile-right-clip">
                <polygon points="845,424 995,346 1145,430 995,508" />
              </clipPath>
            </defs>

            {/* Wireframe earth: latitude/longitude graticule + rim ticks. */}
            <g className="gis-globe">
              <circle className="gis-sphere-fill" cx="600" cy="350" r="286" />
              <g className="gis-graticule" clipPath="url(#gis-sphere-clip)">
                <ellipse className="gis-grid-line" cx="600" cy="350" rx="286" ry="95" />
                <ellipse className="gis-grid-line" cx="600" cy="350" rx="286" ry="190" />
                <ellipse className="gis-grid-line gis-grid-line--major" cx="600" cy="350" rx="95" ry="286" />
                <ellipse className="gis-grid-line" cx="600" cy="350" rx="190" ry="286" />
                <path className="gis-axis" d="M 600 64 V 636" />
                <path className="gis-equator" d="M 314 350 H 886" />
              </g>
              <circle className="gis-sphere-rim" cx="600" cy="350" r="286" />
              <g className="gis-ticks">
                {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((angle) => (
                  <path key={angle} d="M 600 53 V 68" transform={`rotate(${angle} 600 350)`} />
                ))}
              </g>
            </g>

            {/* Armillary rings give the globe real depth as they turn. */}
            <g className="gis-ring gis-ring--meridian">
              <ellipse cx="600" cy="350" rx="332" ry="208" transform="rotate(-24 600 350)" />
            </g>
            <g className="gis-ring gis-ring--equator">
              <ellipse cx="600" cy="350" rx="324" ry="116" transform="rotate(16 600 350)" />
            </g>
            <g className="gis-ring gis-ring--tilt">
              <ellipse cx="600" cy="350" rx="208" ry="324" transform="rotate(32 600 350)" />
            </g>

            {/* Survey control network tied to the globe edges. */}
            <g className="gis-network">
              <path d="M 130 372 L 262 278 L 368 428 L 130 372 M 262 278 L 410 330 M 368 428 L 410 330" />
              <path d="M 1070 372 L 938 278 L 832 428 L 1070 372 M 938 278 L 790 330 M 832 428 L 790 330" />
              <circle cx="130" cy="372" r="4" />
              <circle cx="262" cy="278" r="4" />
              <circle cx="368" cy="428" r="4" />
              <circle cx="410" cy="330" r="3" />
              <circle cx="1070" cy="372" r="4" />
              <circle cx="938" cy="278" r="4" />
              <circle cx="832" cy="428" r="4" />
              <circle cx="790" cy="330" r="3" />
              <text x="118" y="396">CP-01</text>
              <text x="250" y="266">CP-02</text>
              <text x="1010" y="396">CP-03</text>
              <text x="922" y="266">CP-04</text>
            </g>

            {/* Extruded contour tile on the left. */}
            <g className="gis-tile gis-tile--left">
              <ellipse className="gis-tile-shadow" cx="205" cy="524" rx="148" ry="30" />
              <polygon className="gis-tile-side" points="55,430 205,508 205,538 55,460" />
              <polygon className="gis-tile-side gis-tile-side--right" points="205,508 355,424 355,454 205,538" />
              <polygon className="gis-tile-top" points="55,430 205,346 355,424 205,508" />
              <g clipPath="url(#gis-tile-left-clip)">
                <path className="gis-tile-contour" d="M 40 430 C 120 372 190 408 250 372 S 350 372 380 398" />
                <path className="gis-tile-contour" d="M 40 458 C 120 400 190 436 250 400 S 350 400 380 426" />
                <path className="gis-tile-contour" d="M 40 486 C 120 428 190 464 250 428 S 350 428 380 454" />
                <path className="gis-tile-road" d="M 70 448 C 145 414 200 450 340 402" />
              </g>
              <g className="gis-benchmark" transform="translate(205 398)">
                <ellipse className="gis-benchmark-shadow" cx="0" cy="18" rx="19" ry="7" />
                <polygon className="gis-benchmark-side" points="-14,4 0,12 0,34 -14,26" />
                <polygon className="gis-benchmark-side gis-benchmark-side--right" points="0,12 14,4 14,26 0,34" />
                <polygon className="gis-benchmark-top" points="-14,4 0,-4 14,4 0,12" />
                <circle className="gis-benchmark-mark" cx="0" cy="4" r="3" />
              </g>
            </g>

            {/* Extruded contour tile on the right. */}
            <g className="gis-tile gis-tile--right">
              <ellipse className="gis-tile-shadow" cx="995" cy="524" rx="148" ry="30" />
              <polygon className="gis-tile-side" points="845,424 995,508 995,538 845,454" />
              <polygon className="gis-tile-side gis-tile-side--right" points="995,508 1145,430 1145,460 995,538" />
              <polygon className="gis-tile-top" points="845,424 995,346 1145,430 995,508" />
              <g clipPath="url(#gis-tile-right-clip)">
                <path className="gis-tile-contour" d="M 820 398 C 850 372 950 372 1010 408 S 1120 430 1170 430" />
                <path className="gis-tile-contour" d="M 820 426 C 850 400 950 400 1010 436 S 1120 458 1170 458" />
                <path className="gis-tile-contour" d="M 820 454 C 850 428 950 428 1010 464 S 1120 486 1170 486" />
                <path className="gis-tile-road" d="M 860 402 C 1000 450 1055 414 1130 448" />
              </g>
              <g className="gis-benchmark gis-benchmark--right" transform="translate(995 398)">
                <ellipse className="gis-benchmark-shadow" cx="0" cy="18" rx="19" ry="7" />
                <polygon className="gis-benchmark-side" points="-14,4 0,12 0,34 -14,26" />
                <polygon className="gis-benchmark-side gis-benchmark-side--right" points="0,12 14,4 14,26 0,34" />
                <polygon className="gis-benchmark-top" points="-14,4 0,-4 14,4 0,12" />
                <circle className="gis-benchmark-mark" cx="0" cy="4" r="3" />
              </g>
            </g>

            {/* True-north arrow on the globe axis. */}
            <g className="gis-north" transform="translate(600 38)">
              <path d="M 0 24 L -9 -4 L 0 4 L 9 -4 Z" />
              <text x="0" y="38" textAnchor="middle">N</text>
            </g>
          </svg>

          <span className="gis-title">GIS · GEOMATICS</span>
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

        {/* ── Profile circle wrapper: 340×340 ── */}
          <div className="home-enter-pop-soft relative mx-auto mt-4 h-[340px] w-[340px] max-w-full sm:mt-6" style={{ animationDelay: "0.25s" }}>
          {/* Profile image */}
          <div className="hero-avatar-ring absolute inset-0 overflow-hidden rounded-full border-4 border-[color:var(--brand-secondary)] shadow-2xl">
            <HeroTeacherPhoto
              key={heroImage ?? "empty"}
              imageUrl={heroImage}
              alt={heroName}
            />
          </div>

          {/* ── Desktop orbiting icons ── */}
          <div className="hidden md:block">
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
