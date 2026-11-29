"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Layout, SlidersHorizontal, PanelTop } from "lucide-react";
import {
  AppPage,
  AppPageHeader,
  AppDivider,
  AppButton,
  AppCard,
  AppCardHeader,
  AppCardTitle,
  AppCardDescription,
  AppCardContent,
  AppLoadingState,
} from "@/components/ui";
import {
  COURSES_PAGE_DESIGNS,
  DEFAULT_COURSES_PAGE_SETTINGS,
  mergeCoursesPageSettings,
  type CoursesPageDesignId,
  type CoursesPageSettings,
} from "@/features/homepage/courses-page/types";
import {
  useCoursesPageSettings,
  useUpdateCoursesPageSettings,
} from "@/features/homepage/courses-page/hooks";
import { PRIMARY } from "@/features/course-catalog/constants";

function ClassicPreview() {
  return (
    <div className="space-y-2 p-3" aria-hidden="true">
      <div className="rounded-lg border border-border/60 bg-muted/30 p-2">
        <div className="mb-1 h-2 w-16 rounded bg-primary/25" />
        <div className="flex gap-2">
          <div className="flex-1 space-y-1">
            <div className="h-1.5 w-20 rounded bg-foreground/15" />
            <div className="h-1.5 w-full rounded bg-foreground/10" />
            <div className="flex gap-1 pt-1">
              <div className="h-4 w-10 rounded bg-primary/15" />
              <div className="h-4 w-10 rounded bg-primary/15" />
              <div className="h-4 w-10 rounded bg-primary/15" />
            </div>
          </div>
          <div className="h-12 w-16 rounded-md bg-muted" />
        </div>
      </div>
      <div className="flex gap-2">
        <div className="w-14 shrink-0 space-y-1 rounded-md border border-border/60 bg-muted/20 p-1.5">
          <div className="h-1.5 w-full rounded bg-foreground/15" />
          <div className="h-2 w-full rounded bg-muted" />
          <div className="h-2 w-full rounded bg-muted" />
          <div className="h-2 w-full rounded bg-muted" />
        </div>
        <div className="grid flex-1 grid-cols-3 gap-1">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="rounded-md border border-border/60 bg-card p-1">
              <div className="mb-1 h-5 rounded bg-muted" />
              <div className="h-1 w-full rounded bg-foreground/10" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function TopFiltersPreview() {
  return (
    <div className="space-y-2 p-3" aria-hidden="true">
      <div className="rounded-lg border border-border/60 bg-muted/30 p-2">
        <div className="mb-2 flex items-center gap-1">
          <SlidersHorizontal className="h-3 w-3 text-primary/70" />
          <div className="h-1.5 w-10 rounded bg-foreground/15" />
        </div>
        <div className="grid grid-cols-4 gap-1">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="space-y-1">
              <div className="h-1 w-8 rounded bg-foreground/10" />
              <div className="h-3 rounded bg-muted" />
            </div>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-1">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="rounded-md border border-border/60 bg-card p-1">
            <div className="mb-1 h-5 rounded bg-muted" />
            <div className="h-1 w-full rounded bg-foreground/10" />
          </div>
        ))}
      </div>
    </div>
  );
}

function DesignPreview({ id }: { id: CoursesPageDesignId }) {
  return id === "classic" ? <ClassicPreview /> : <TopFiltersPreview />;
}

export default function CoursesPageDesignSettingsPage() {
  const { data, isLoading } = useCoursesPageSettings();
  const update = useUpdateCoursesPageSettings();
  const [form, setForm] = useState<CoursesPageSettings>(DEFAULT_COURSES_PAGE_SETTINGS);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (data) setForm(mergeCoursesPageSettings(data));
  }, [data]);

  const saving = update.isPending;
  const selectedDesign = useMemo(
    () => COURSES_PAGE_DESIGNS.find((d) => d.id === form.design) ?? COURSES_PAGE_DESIGNS[0],
    [form.design],
  );

  const save = () => update.mutate(form);

  if (isLoading) {
    return (
      <AppPage maxWidth="xl">
        <AppPageHeader
          title="تصميم صفحة الكورسات"
          description="اختر شكل عرض صفحة الكورسات للزوار"
        />
        <AppDivider className="mb-6" />
        <AppLoadingState />
      </AppPage>
    );
  }

  return (
    <AppPage maxWidth="xl">
      <AppPageHeader
        title="تصميم صفحة الكورسات"
        description="اختر التصميم المناسب لصفحة جميع الكورسات في موقعك"
      />
      <AppDivider className="mb-6" />

      <div className="space-y-6">
        <AppCard>
          <AppCardHeader>
            <AppCardTitle className="flex items-center gap-2">
              <Layout className="h-4 w-4" style={{ color: PRIMARY }} />
              التصميم المُفعّل
            </AppCardTitle>
            <AppCardDescription>
              {selectedDesign.name} — {selectedDesign.description}
            </AppCardDescription>
          </AppCardHeader>
          <AppCardContent>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {COURSES_PAGE_DESIGNS.map((design) => {
                const active = form.design === design.id;
                return (
                  <button
                    key={design.id}
                    type="button"
                    onClick={() => setForm({ design: design.id })}
                    className={`group relative overflow-hidden rounded-2xl border-2 text-start transition-all duration-300 hover:-translate-y-1 hover:shadow-xl ${
                      active
                        ? "border-[var(--brand-primary)] shadow-lg"
                        : "border-border hover:border-[var(--brand-primary)]/50"
                    }`}
                  >
                    {active && (
                      <span
                        className="absolute start-3 top-3 z-10 inline-flex h-7 w-7 items-center justify-center rounded-full text-white shadow"
                        style={{ backgroundColor: "var(--brand-primary)" }}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                      </span>
                    )}

                    <div className="bg-muted/20">
                      <DesignPreview id={design.id} />
                    </div>

                    <div className="bg-card p-4">
                      <div className="flex items-center gap-2 text-sm font-bold">
                        {design.id === "classic" ? (
                          <Layout className="h-4 w-4" style={{ color: PRIMARY }} />
                        ) : (
                          <PanelTop className="h-4 w-4" style={{ color: PRIMARY }} />
                        )}
                        {design.name}
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                        {design.description}
                      </p>
                      <span
                        className="mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold text-white transition-colors"
                        style={{ backgroundColor: active ? "var(--brand-primary)" : "#94a3b8" }}
                      >
                        {active ? "التصميم المُفعّل" : "اختيار هذا التصميم"}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </AppCardContent>
        </AppCard>

        <div className="flex justify-end">
          <AppButton onClick={save} loading={saving} disabled={saving}>
            حفظ الإعدادات
          </AppButton>
        </div>
      </div>
    </AppPage>
  );
}
