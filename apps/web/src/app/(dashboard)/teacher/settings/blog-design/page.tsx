"use client";

import { useState } from "react";
import { Check, LayoutTemplate, Newspaper } from "lucide-react";
import { toast } from "sonner";
import {
  AppButton,
  AppCard,
  AppCardContent,
  AppCardDescription,
  AppCardHeader,
  AppCardTitle,
  AppDivider,
  AppErrorState,
  AppLoadingState,
  AppPage,
  AppPageHeader,
} from "@/components/ui";
import { BLOG_LISTING_DESIGNS, type BlogListingDesign } from "@/features/blog/types";
import { useSettingsGroup, useUpdateSettingsGroup } from "@/features/settings/hooks";

const DESIGN_OPTIONS: Record<BlogListingDesign, { title: string; description: string }> = {
  classic: {
    title: "التصميم الكلاسيكي",
    description: "الشكل الحالي للمدونة مع البطاقة العلوية ومشهد المجلة ثلاثي الأبعاد.",
  },
  compact: {
    title: "تصميم بدون الجزء العلوي",
    description: "يُخفى المستطيل الموجود في أعلى الصفحة، وتبقى كل العناصر تحته كما هي.",
  },
};

function DesignPreview({ design }: { design: BlogListingDesign }) {
  return (
    <div className="rounded-lg border border-border/70 bg-muted/40 p-2.5" aria-hidden="true">
      <div className="flex items-center justify-between">
        <span className="h-1.5 w-12 rounded-full bg-muted-foreground/30" />
        <span className="h-1.5 w-6 rounded-full bg-muted-foreground/20" />
      </div>
      {design === "classic" ? (
        <div className="mt-2 flex h-14 items-center gap-2 rounded-md border border-border/70 bg-card p-2">
          <div className="flex-1 space-y-1.5">
            <span className="block h-2 w-4/5 rounded-full" style={{ background: "var(--brand-primary)" }} />
            <span className="block h-1.5 w-3/5 rounded-full bg-muted-foreground/25" />
            <span className="block h-1.5 w-2/5 rounded-full bg-muted-foreground/20" />
          </div>
          <span
            className="h-9 w-9 rotate-6 rounded-md border"
            style={{ background: "color-mix(in srgb, var(--brand-primary) 12%, transparent)", borderColor: "color-mix(in srgb, var(--brand-primary) 30%, transparent)" }}
          />
        </div>
      ) : (
        <div className="mt-2 h-2 rounded-full border border-dashed border-border" />
      )}
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-9 rounded-md border border-border/70 bg-card p-1.5">
            <span className="block h-4 w-full rounded-sm bg-muted-foreground/20" />
            <span className="mt-1 block h-1 w-3/5 rounded-full bg-muted-foreground/25" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function BlogDesignSettingsPage() {
  const { data, isLoading, isError, refetch } = useSettingsGroup("blog");
  const update = useUpdateSettingsGroup();
  // null means "follow what is saved on the server"; only an explicit click
  // creates a local draft, so a successful save never flickers back.
  const [draft, setDraft] = useState<BlogListingDesign | null>(null);

  const selected: BlogListingDesign =
    draft ?? (data?.design === "compact" ? "compact" : "classic");

  if (isLoading) return <AppLoadingState />;
  if (isError) return <AppErrorState onRetry={() => refetch()} />;

  const save = () => {
    update.mutate(
      { group: "blog", values: { design: selected } },
      {
        onSuccess: () => {
          setDraft(null);
          toast.success("تم حفظ تصميم صفحة المدونة بنجاح.");
        },
        onError: () => toast.error("تعذر حفظ التصميم. حاول مرة أخرى."),
      },
    );
  };

  return (
    <AppPage maxWidth="xl">
      <AppPageHeader
        title="تصميم صفحة المدونة"
        description="اختر شكل صفحة المقالات للزوار: مع البطاقة العلوية أو بدونها."
      />
      <AppDivider className="mb-8" />

      <AppCard>
        <AppCardHeader>
          <AppCardTitle>إيه تصميم صفحة المدونة؟</AppCardTitle>
          <AppCardDescription>
            التغيير يظهر فور حفظ الإعدادات على صفحة المدونة العامة، ولا يؤثر على مقالات المدونة نفسها.
          </AppCardDescription>
        </AppCardHeader>
        <AppCardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            {BLOG_LISTING_DESIGNS.map((design) => {
              const active = selected === design;
              return (
                <button
                  key={design}
                  type="button"
                  onClick={() => setDraft(design)}
                  aria-pressed={active}
                  className={`rounded-xl border-2 p-3 text-right transition-colors ${
                    active
                      ? "border-[var(--brand-primary)]"
                      : "border-border hover:border-[var(--brand-primary)]/50"
                  }`}
                  style={active ? { background: "color-mix(in srgb, var(--brand-primary) 5%, transparent)" } : undefined}
                >
                  <DesignPreview design={design} />
                  <div className="mt-3 flex items-start gap-2.5">
                    <span
                      className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md"
                      style={{
                        background: active ? "var(--brand-primary)" : "color-mix(in srgb, var(--brand-primary) 10%, transparent)",
                        color: active ? "var(--brand-primary-contrast)" : "var(--brand-primary)",
                      }}
                    >
                      {design === "classic" ? <Newspaper className="h-3.5 w-3.5" /> : <LayoutTemplate className="h-3.5 w-3.5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold">{DESIGN_OPTIONS[design].title}</p>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{DESIGN_OPTIONS[design].description}</p>
                    </div>
                    {active && <Check className="h-4 w-4 shrink-0" style={{ color: "var(--brand-primary)" }} />}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex justify-end">
            <AppButton onClick={save} loading={update.isPending} disabled={draft === null || update.isPending}>
              حفظ التصميم
            </AppButton>
          </div>
        </AppCardContent>
      </AppCard>
    </AppPage>
  );
}
