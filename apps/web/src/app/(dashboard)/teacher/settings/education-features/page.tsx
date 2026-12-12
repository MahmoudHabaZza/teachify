"use client";

import { useState } from "react";
import { Save, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import {
  AppButton,
  AppCard,
  AppDivider,
  AppErrorState,
  AppLoadingState,
  AppPage,
  AppPageHeader,
  AppSwitch,
} from "@/components/ui";
import {
  useEducationFeatures,
  useUpdateEducationFeatures,
} from "@/features/education-features/hooks";
import type {
  EducationFeatureFlags,
  EducationFeatureKey,
} from "@/features/education-features/types";
import { useCan } from "@/hooks/useCan";

const FEATURES: Array<{
  key: EducationFeatureKey;
  label: string;
  description: string;
  disableWarning: string;
}> = [
  {
    key: "has_educational_stages",
    label: "المستويات التعليمية",
    description:
      "إدارة المستويات التعليمية وربطها بالمحتوى. إيقافها يخفي أقسامها وصفحاتها مؤقتًا.",
    disableWarning:
      "ستُخفى أقسام وصفحات المستويات التعليمية مؤقتًا، مع الاحتفاظ بالبيانات والروابط لإعادتها عند التفعيل.",
  },
  {
    key: "has_educational_subjects",
    label: "المواد التعليمية",
    description:
      "إنشاء المواد التعليمية وربطها بالكورسات واستخدامها في الفلاتر.",
    disableWarning:
      "ستُخفى المواد التعليمية مؤقتًا مع الاحتفاظ بها وبروابطها بالكورسات، وستعود عند إعادة التفعيل.",
  },
];

export default function EducationFeaturesSettingsPage() {
  const canManage = useCan("education_features.manage");
  const { data, isPending, isError, refetch } = useEducationFeatures();
  const update = useUpdateEducationFeatures();
  const [draft, setDraft] = useState<Partial<EducationFeatureFlags>>({});

  if (!canManage) {
    return (
      <AppErrorState
        title="غير مسموح"
        description="ليس لديك صلاحية إدارة إعدادات الميزات التعليمية."
      />
    );
  }

  if (isPending) {
    return <AppLoadingState label="جارٍ تحميل إعدادات التعليم..." />;
  }
  if (isError || !data) {
    return (
      <AppErrorState
        title="تعذر تحميل الإعدادات"
        description="تعذر جلب إعدادات الميزات التعليمية. تحقق من اتصالك ثم أعد المحاولة."
        onRetry={() => void refetch()}
      />
    );
  }

  const form: EducationFeatureFlags = { ...data, ...draft };

  const save = () => {
    update.mutate(draft, {
      onSuccess: () => {
        setDraft({});
        toast.success("تم حفظ إعدادات الميزات التعليمية بنجاح.");
      },
      onError: () => toast.error("تعذر حفظ الإعدادات. حاول مرة أخرى."),
    });
  };

  return (
    <AppPage maxWidth="xl">
      <AppPageHeader
        title="الميزات التعليمية"
        description="فعّل أو أوقف المستويات والمواد التعليمية لهذه الأكاديمية. الإيقاف يخفيها مؤقتًا ويحفظ بياناتها لإعادتها عند التفعيل."
      />
      <AppDivider className="mb-8" />

      <AppCard className="p-6">
        <div className="divide-y">
          {FEATURES.map((feature) => {
            const enabled = form[feature.key];
            const willDisable = enabled && draft[feature.key] === false;

            return (
              <div key={feature.key} className="py-5 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-6">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{feature.label}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {feature.description}
                    </p>
                  </div>
                  <AppSwitch
                    checked={enabled}
                    disabled={update.isPending}
                    onCheckedChange={(value) =>
                      setDraft((prev) => ({ ...prev, [feature.key]: value }))
                    }
                    aria-label={`تفعيل ${feature.label}`}
                  />
                </div>
                {willDisable && (
                  <div className="mt-4 flex gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                    <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{feature.disableWarning}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-6 flex justify-end">
          <AppButton
            onClick={save}
            loading={update.isPending}
            disabled={update.isPending || Object.keys(draft).length === 0}
          >
            <Save className="h-4 w-4" />
            حفظ الإعدادات
          </AppButton>
        </div>
      </AppCard>
    </AppPage>
  );
}
