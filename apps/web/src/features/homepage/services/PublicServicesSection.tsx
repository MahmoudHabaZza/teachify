"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BadgeCheck,
  BriefcaseBusiness,
  Check,
  MessageCircle,
  Sparkles,
} from "lucide-react";
import { routes } from "@/constants/routes";
import { formatNumber } from "@/lib/format";
import { useUiStore } from "@/stores/ui.store";
import type { ServiceRecord } from "@/features/services/types";
import {
  PRIMARY,
  SECONDARY,
  tint,
  whatsappLink,
} from "@/features/services/ui";

/** Only a taste of the catalogue lives on the homepage. */
const MAX_VISIBLE_SERVICES = 4;

function ServicePreviewCard({
  service,
  index,
}: {
  service: ServiceRecord;
  index: number;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const hasImage = Boolean(service.image_url) && !imageFailed;
  const highlights = (service.highlights ?? []).slice(0, 2);

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-3xl border border-border bg-card text-card-foreground shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-[color:var(--brand-primary)] hover:shadow-xl">
      <span
        aria-hidden="true"
        className="absolute inset-x-0 top-0 z-20 h-1"
        style={{ background: `linear-gradient(90deg, ${PRIMARY}, ${SECONDARY})` }}
      />

      <div className="relative aspect-[16/10] overflow-hidden bg-muted">
        {hasImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={service.image_url!}
            alt={service.title}
            loading="lazy"
            onError={() => setImageFailed(true)}
            className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
          />
        ) : (
          <div
            className="flex h-full items-center justify-center"
            style={{
              background: `radial-gradient(circle at 28% 18%, ${tint(PRIMARY, 20)}, transparent 60%), radial-gradient(circle at 82% 82%, ${tint(SECONDARY, 16)}, transparent 55%)`,
            }}
          >
            <span
              className="flex h-16 w-16 items-center justify-center rounded-2xl border bg-card/70 backdrop-blur-md sm:h-20 sm:w-20 sm:rounded-3xl"
              style={{ borderColor: tint(PRIMARY, 30), color: PRIMARY }}
            >
              <BriefcaseBusiness className="h-8 w-8 sm:h-9 sm:w-9" />
            </span>
          </div>
        )}

        <span className="absolute end-4 top-4 rounded-full border border-border bg-card/85 px-3 py-1 text-[11px] font-extrabold tabular-nums text-foreground backdrop-blur-md">
          {String(index + 1).padStart(2, "0")}
        </span>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-card to-transparent" />
      </div>

      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <h3 className="font-sans text-lg font-bold leading-snug text-foreground">
          <Link
            href={`${routes.publicServices}/${service.id}`}
            className="transition-colors hover:text-[color:var(--brand-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--brand-primary)] focus-visible:ring-offset-2"
          >
            {service.title}
          </Link>
        </h3>

        {service.summary && (
          <p className="mt-2 line-clamp-2 text-sm leading-7 text-muted-foreground">
            {service.summary}
          </p>
        )}

        {highlights.length > 0 && (
          <ul className="mt-4 space-y-2">
            {highlights.map((highlight, i) => (
              <li
                key={`${service.id}-${i}`}
                className="flex items-start gap-2 text-xs leading-6 text-foreground"
              >
                <span
                  className="mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full"
                  style={{ background: tint(PRIMARY, 14), color: PRIMARY }}
                >
                  <Check className="h-3 w-3" />
                </span>
                <span className="line-clamp-1">{highlight}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-auto flex items-center gap-2 pt-5">
          <Link
            href={`${routes.publicServices}/${service.id}`}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-extrabold transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--brand-primary)] focus-visible:ring-offset-2"
            style={{
              background: PRIMARY,
              color: "var(--brand-primary-contrast)",
              boxShadow: `0 10px 24px -14px ${PRIMARY}`,
            }}
          >
            عرض التفاصيل
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>

          {service.contact_phone && (
            <a
              href={whatsappLink(service.contact_phone)}
              target="_blank"
              rel="noreferrer"
              aria-label={`تواصل واتساب بخصوص ${service.title}`}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

/**
 * Public homepage "خدماتنا" section.
 *
 * Rendered only for tenants with the `has_services` feature flag (the server
 * decides whether to fetch the catalogue at all). It shows a short preview of
 * the first few services and routes visitors to the full `/services` page.
 */
export function PublicServicesSection({
  services,
  tenantName,
}: {
  services: ServiceRecord[];
  tenantName?: string;
}) {
  const isDark = useUiStore((state) => state.theme === "dark");
  const visibleServices = services.slice(0, MAX_VISIBLE_SERVICES);

  if (visibleServices.length === 0) return null;

  const ink = isDark ? "#F2EDE6" : "#211B14";
  const muted = isDark ? "#A79E92" : "#6E665C";
  const hairline = isDark ? "rgba(255,255,255,0.09)" : "rgba(0,0,0,0.08)";
  const remaining = services.length - visibleServices.length;

  return (
    <section
      id="services"
      dir="rtl"
      aria-labelledby="home-services-title"
      className="relative w-full overflow-hidden py-16 sm:py-20 lg:py-24"
      style={{
        background: isDark
          ? "linear-gradient(170deg, #0e0c14 0%, #16121c 55%, #0e0c14 100%)"
          : "linear-gradient(170deg, #fdfbf7 0%, #f7f1e7 55%, #fdfbf7 100%)",
      }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: isDark
            ? "radial-gradient(rgba(255,255,255,0.035) 0.6px, transparent 0.6px)"
            : "radial-gradient(rgba(120,80,40,0.045) 0.6px, transparent 0.6px)",
          backgroundSize: "26px 26px",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -start-24 top-16 h-72 w-72 rounded-full blur-[120px]"
        style={{ background: tint(PRIMARY, isDark ? 22 : 16) }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -end-24 bottom-0 h-80 w-80 rounded-full blur-[130px]"
        style={{ background: tint(SECONDARY, isDark ? 18 : 14) }}
      />

      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid items-end gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-12">
          <div className="max-w-2xl">
            <span
              className="inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[11px] font-extrabold"
              style={{
                background: tint(PRIMARY, 14),
                color: PRIMARY,
                border: `1px solid ${tint(PRIMARY, 30)}`,
              }}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              خدماتنا التعليمية
            </span>

            <h2
              id="home-services-title"
              className="mt-4 text-3xl font-extrabold leading-[1.3] text-balance sm:text-4xl lg:text-[2.6rem]"
              style={{ color: ink }}
            >
              حلول تعليمية{" "}
              <span style={{ color: PRIMARY }}>مصمّمة لاحتياجك</span>
            </h2>

            <p
              className="mt-5 border-s-2 ps-5 text-sm leading-loose sm:text-base"
              style={{ color: muted, borderColor: PRIMARY }}
            >
              {tenantName
                ? `خدمات تعليمية يقدّمها ${tenantName} لمساعدتك على الوصول إلى هدفك، مع تواصل مباشر وفريق متخصص يرافقك خطوة بخطوة.`
                : "خدمات تعليمية مصمّمة لمساعدتك على الوصول إلى هدفك، مع تواصل مباشر وفريق متخصص يرافقك خطوة بخطوة."}
            </p>
          </div>

          <div className="flex items-center gap-4 lg:flex-col lg:items-end lg:gap-5">
            <div
              className="flex items-center gap-3 rounded-2xl border px-4 py-3"
              style={{
                borderColor: hairline,
                background: isDark ? "rgba(255,255,255,0.03)" : "rgba(255,255,255,0.55)",
              }}
            >
              <span
                className="flex h-11 w-11 items-center justify-center rounded-xl"
                style={{ background: tint(PRIMARY, 14), color: PRIMARY }}
              >
                <BadgeCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="leading-tight">
                <span className="block text-lg font-extrabold tabular-nums" style={{ color: ink }}>
                  {formatNumber(services.length)}
                </span>
                <span className="block text-[11px] font-bold" style={{ color: muted }}>
                  خدمة متاحة
                </span>
              </span>
            </div>

            <Link
              href={routes.publicServices}
              className="group hidden items-center gap-2.5 rounded-full py-1.5 pe-1.5 text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] focus-visible:ring-offset-2 lg:inline-flex"
              style={{ color: PRIMARY }}
            >
              كل الخدمات
              <span
                className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--brand-primary-contrast)] transition-transform duration-300 group-hover:scale-110"
                style={{ background: PRIMARY, boxShadow: "0 6px 16px rgba(0,0,0,0.16)" }}
              >
                <ArrowLeft
                  aria-hidden="true"
                  className="h-4 w-4 transition-transform duration-300 group-hover:-translate-x-0.5"
                />
              </span>
            </Link>
          </div>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:mt-12 lg:grid-cols-4">
          {visibleServices.map((service, index) => (
            <ServicePreviewCard key={service.id} service={service} index={index} />
          ))}
        </div>

        <div
          className="mt-10 flex flex-col items-center justify-between gap-4 rounded-3xl border p-5 text-center sm:flex-row sm:p-6 sm:text-start"
          style={{
            borderColor: hairline,
            background: `linear-gradient(120deg, ${tint(PRIMARY, isDark ? 16 : 9)}, ${tint(SECONDARY, isDark ? 14 : 8)})`,
          }}
        >
          <div>
            <p className="text-sm font-extrabold sm:text-base" style={{ color: ink }}>
              {remaining > 0
                ? `و${formatNumber(remaining)} خدمات أخرى بانتظارك`
                : "محتاج خدمة مخصّصة؟"}
            </p>
            <p className="mt-1 text-xs leading-6 sm:text-sm" style={{ color: muted }}>
              {remaining > 0
                ? "تفضّل بزيارة دليل الخدمات الكامل للاطلاع على كل التفاصيل ووسائل التواصل."
                : "تصفّح دليل الخدمات للاطلاع على كل التفاصيل ووسائل التواصل المباشر."}
            </p>
          </div>

          <Link
            href={routes.publicServices}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-extrabold transition-transform hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--brand-primary)] focus-visible:ring-offset-2"
            style={{
              background: PRIMARY,
              color: "var(--brand-primary-contrast)",
              boxShadow: `0 14px 30px -16px ${PRIMARY}`,
            }}
          >
            عرض جميع الخدمات
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
