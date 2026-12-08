import Link from "next/link";
import { ArrowLeft, BriefcaseBusiness, Sparkles } from "lucide-react";
import { routes } from "@/constants/routes";
import type { ServiceRecord } from "@/features/services/types";
import { toAbsoluteAssetUrl } from "@/lib/url";

export function HomeServicesSection({
  services,
  totalCount,
}: {
  services: ServiceRecord[];
  totalCount: number;
}) {
  if (services.length === 0) return null;

  return (
    <section
      id="services"
      dir="rtl"
      className="relative isolate overflow-hidden border-y border-border/60 bg-gradient-to-b from-background via-[color-mix(in_srgb,var(--brand-primary)_3%,hsl(var(--background)))] to-background py-16 sm:py-20 lg:py-24"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -start-28 top-12 h-72 w-72 rounded-full bg-[color-mix(in_srgb,var(--brand-primary)_12%,transparent)] blur-[100px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -end-24 bottom-0 h-64 w-64 rounded-full bg-[color-mix(in_srgb,var(--brand-secondary)_12%,transparent)] blur-[90px]"
      />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-9 flex flex-col gap-6 sm:mb-12 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-[color:var(--brand-primary)]/15 bg-[color-mix(in_srgb,var(--brand-primary)_8%,hsl(var(--background)))] px-3.5 py-1.5 text-xs font-bold text-[color:var(--brand-primary)]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              خدماتنا
            </span>
            <h2 className="mt-4 text-3xl font-black leading-tight tracking-tight text-foreground sm:text-4xl">
              خدمات تساعدك على التقدّم
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-7 text-muted-foreground sm:text-base">
              تعرّف على الخدمات المتاحة واختر ما يناسب احتياجك.
            </p>
          </div>

          <Link
            href={routes.publicServices}
            className="inline-flex w-fit shrink-0 items-center gap-2 rounded-xl border border-border bg-card/80 px-4 py-3 text-sm font-bold text-foreground shadow-sm transition hover:border-[color:var(--brand-primary)]/40 hover:text-[color:var(--brand-primary)]"
          >
            {totalCount > services.length ? "استكشف كل الخدمات" : "عرض صفحة الخدمات"}
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {services.map((service, index) => {
            const imageUrl = toAbsoluteAssetUrl(service.image_url);
            const description = service.summary || service.description;

            return (
              <Link
                key={service.id}
                href={`${routes.publicServices}/${service.id}`}
                className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-border/70 bg-card text-card-foreground shadow-sm transition duration-300 hover:-translate-y-1 hover:border-[color:var(--brand-primary)]/40 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--brand-primary)] focus-visible:ring-offset-2"
              >
                <div className="relative aspect-[16/9] overflow-hidden bg-muted">
                  {imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={imageUrl}
                      alt={service.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center bg-[radial-gradient(circle_at_25%_20%,color-mix(in_srgb,var(--brand-primary)_18%,transparent),transparent_55%),radial-gradient(circle_at_80%_85%,color-mix(in_srgb,var(--brand-secondary)_20%,transparent),transparent_50%)]">
                      <span className="flex h-16 w-16 items-center justify-center rounded-2xl border border-border/70 bg-card/75 text-[color:var(--brand-primary)] shadow-sm backdrop-blur">
                        <BriefcaseBusiness className="h-7 w-7" aria-hidden="true" />
                      </span>
                    </div>
                  )}
                  <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-card/70 to-transparent" />
                  <span className="absolute start-4 top-4 rounded-full border border-white/20 bg-black/45 px-3 py-1 text-xs font-bold text-white backdrop-blur">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                </div>

                <div className="flex flex-1 flex-col p-5 sm:p-6">
                  <h3 className="text-lg font-extrabold leading-snug text-foreground transition-colors group-hover:text-[color:var(--brand-primary)]">
                    {service.title}
                  </h3>
                  {description && (
                    <p className="mt-2 line-clamp-3 text-sm leading-7 text-muted-foreground">
                      {description}
                    </p>
                  )}
                  <span className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-[color:var(--brand-primary)]">
                    اكتشف التفاصيل
                    <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" aria-hidden="true" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>

        <div className="mt-8 flex items-center justify-center sm:hidden">
          <Link
            href={routes.publicServices}
            className="inline-flex items-center gap-2 rounded-xl bg-[color:var(--brand-primary)] px-5 py-3 text-sm font-bold text-[color:var(--brand-primary-contrast)] shadow-md transition hover:brightness-105"
          >
            عرض المزيد من الخدمات
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
