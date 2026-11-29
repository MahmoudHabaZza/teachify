"use client";

import { useState } from "react";
import { usePublicHero } from "@/features/homepage/hero/hooks";
import { cn } from "@/lib/cn";

const WHATSAPP_GREEN = "#25D366";
const WHATSAPP_DARK = "#1DA851";

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}

export function WhatsAppFloatButton() {
  const { data: hero } = usePublicHero();
  const [showTooltip, setShowTooltip] = useState(false);

  const rawNumber = hero?.socialLinks?.whatsapp || hero?.socialLinks?.phone || "";
  const cleanNumber = rawNumber.replace(/[^0-9]/g, "");
  const href = cleanNumber ? `https://wa.me/${cleanNumber}` : "#";

  if (!cleanNumber) return null;

  return (
    <div dir="rtl" className={cn("fixed bottom-5 start-5 z-[70]")}>
      <div className="relative flex items-center">
        {/* Pulsing halo */}
        <span
          className="pointer-events-none absolute inset-0 -m-1.5 rounded-full opacity-40"
          style={{
            backgroundColor: WHATSAPP_GREEN,
            animation: "ping 2.4s cubic-bezier(0, 0, 0.2, 1) infinite",
          }}
        />

        {/* Hover tooltip */}
        <div
          className={cn(
            "pointer-events-none absolute start-full ms-4 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold text-white shadow-xl transition-all duration-300",
            showTooltip
              ? "translate-x-0 opacity-100"
              : "-translate-x-1.5 opacity-0",
          )}
          style={{
            backgroundColor: WHATSAPP_DARK,
            boxShadow: `0 10px 30px rgba(0,0,0,0.18), 0 0 0 1px rgba(255,255,255,0.08)`,
          }}
        >
          تواصل معنا عبر واتساب
          <span
            className="absolute end-full top-1/2 -translate-y-1/2 border-8 border-transparent"
            style={{ borderRightColor: WHATSAPP_DARK }}
          />
        </div>

        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="تواصل معنا عبر واتساب"
          title="تواصل معنا عبر واتساب"
          onMouseEnter={() => setShowTooltip(true)}
          onMouseLeave={() => setShowTooltip(false)}
          onFocus={() => setShowTooltip(true)}
          onBlur={() => setShowTooltip(false)}
          className="group relative flex h-14 w-14 items-center justify-center rounded-full text-white transition-all duration-300 hover:scale-110 active:scale-95"
          style={{
            background: `linear-gradient(135deg, ${WHATSAPP_GREEN} 0%, ${WHATSAPP_DARK} 100%)`,
            boxShadow: `0 10px 28px rgba(37,211,102,0.45), inset 0 1px 0 rgba(255,255,255,0.28)`,
          }}
        >
          <span
            className="pointer-events-none absolute inset-0 rounded-full opacity-0 ring-2 ring-white/60 transition-opacity duration-300 group-hover:opacity-100"
          />
          <WhatsAppIcon className="h-7 w-7 transition-transform duration-300 group-hover:scale-110" />
        </a>
      </div>
    </div>
  );
}
