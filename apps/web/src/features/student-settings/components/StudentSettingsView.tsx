"use client";

import { useMemo, useState } from "react";
import { Bell, Globe2, Monitor, Moon, Sun } from "lucide-react";
import { toast } from "sonner";
import {
  AppButton,
  AppCard,
  AppCardContent,
  AppCardDescription,
  AppCardHeader,
  AppCardTitle,
  AppErrorState,
  AppLoadingState,
  AppSelect,
  AppSelectContent,
  AppSelectItem,
  AppSelectTrigger,
  AppSelectValue,
  AppSwitch,
} from "@/components/ui";
import { useUiStore, type ThemeMode } from "@/stores/ui.store";
import { cn } from "@/lib/cn";
import {
  COMMON_TIMEZONES,
  STUDENT_NOTIFICATION_TYPES,
  defaultPreference,
} from "../constants";
import {
  useStudentNotificationPreferences,
  useStudentSettings,
  useUpdateStudentNotificationPreferences,
  useUpdateStudentSettings,
} from "../hooks";
import type { NotificationPreferenceDraft } from "../types";

function errorMessage(error: unknown, fallback: string): string {
  const message = (error as { message?: string } | null)?.message;
  return message || fallback;
}

type PreferenceChannel = "in_app_enabled" | "email_enabled" | "whatsapp_enabled";

const CHANNELS: Array<{ key: PreferenceChannel; label: string }> = [
  { key: "in_app_enabled", label: "داخل التطبيق" },
  { key: "email_enabled", label: "البريد الإلكتروني" },
  { key: "whatsapp_enabled", label: "واتساب" },
];

export function StudentSettingsView() {
  const theme = useUiStore((state) => state.theme);
  const setTheme = useUiStore((state) => state.setTheme);

  const settingsQuery = useStudentSettings();
  const preferencesQuery = useStudentNotificationPreferences();
  const updateSettings = useUpdateStudentSettings();
  const updatePreferences = useUpdateStudentNotificationPreferences();

  // Keep the query data as the source of truth and store only unsaved drafts.
  // This avoids effect-driven state resets and keeps edits intact if a query
  // refetches while the learner is still filling the form.
  const [timezoneDraft, setTimezoneDraft] = useState<string | null>(null);
  const [preferenceDrafts, setPreferenceDrafts] = useState<
    Record<string, NotificationPreferenceDraft>
  >({});
  const timezone = timezoneDraft ?? settingsQuery.data?.timezone ?? "UTC";
  const settingsDirty = timezone !== settingsQuery.data?.timezone;

  const preferences = useMemo(() => {
    const merged: Record<string, NotificationPreferenceDraft> = {};
    for (const item of STUDENT_NOTIFICATION_TYPES) {
      merged[item.type] = defaultPreference(item.type);
    }
    for (const saved of preferencesQuery.data ?? []) {
      merged[saved.notification_type] = {
        notification_type: saved.notification_type,
        in_app_enabled: saved.in_app_enabled,
        email_enabled: saved.email_enabled,
        whatsapp_enabled: saved.whatsapp_enabled,
      };
    }
    return { ...merged, ...preferenceDrafts };
  }, [preferencesQuery.data, preferenceDrafts]);

  const timezoneOptions = useMemo(() => {
    const options: Array<{ value: string; label: string }> =
      COMMON_TIMEZONES.map((item) => ({
        value: item.value,
        label: item.label,
      }));
    if (!options.some((item) => item.value === timezone)) {
      options.unshift({ value: timezone, label: timezone });
    }
    return options;
  }, [timezone]);

  if (settingsQuery.isLoading || preferencesQuery.isLoading) {
    return (
      <AppLoadingState
        label="جارٍ تحميل الإعدادات..."
        className="min-h-[60vh]"
      />
    );
  }

  if (settingsQuery.isError || preferencesQuery.isError) {
    const retry = () => {
      void settingsQuery.refetch();
      void preferencesQuery.refetch();
    };
    return (
      <AppErrorState
        title="تعذّر تحميل الإعدادات"
        description="حدثت مشكلة أثناء جلب تفضيلاتك. حاول مرة أخرى."
        onRetry={retry}
        className="min-h-[60vh]"
      />
    );
  }

  const saveSettings = async () => {
    try {
      await updateSettings.mutateAsync({ timezone });
      setTimezoneDraft(null);
      toast.success("تم حفظ الإعدادات بنجاح.");
    } catch (error) {
      toast.error(errorMessage(error, "تعذّر حفظ الإعدادات. حاول مرة أخرى."));
    }
  };

  const savePreferences = async () => {
    try {
      await updatePreferences.mutateAsync(Object.values(preferences));
      setPreferenceDrafts({});
      toast.success("تم حفظ تفضيلات الإشعارات بنجاح.");
    } catch (error) {
      toast.error(
        errorMessage(error, "تعذّر حفظ تفضيلات الإشعارات. حاول مرة أخرى."),
      );
    }
  };

  const setChannel = (
    type: string,
    channel: PreferenceChannel,
    enabled: boolean,
  ) => {
    setPreferenceDrafts((current) => ({
      ...current,
      [type]: {
        ...defaultPreference(type),
        ...preferences[type],
        [channel]: enabled,
      },
    }));
  };

  const setThemePreference = (next: ThemeMode) => {
    setTheme(next);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-foreground">الإعدادات</h1>
        <p className="text-sm text-muted-foreground">
          تحكّم في طريقة عرض المنصة والإشعارات التي تصلك. بياناتك الشخصية
          تُدار منفصلاً من «المعلومات الشخصية».
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <AppCard className="h-full">
          <AppCardHeader>
            <div className="flex items-center gap-2">
              <Monitor className="h-5 w-5 text-primary" aria-hidden="true" />
              <AppCardTitle>تفضيلات العرض</AppCardTitle>
            </div>
            <AppCardDescription>
              اضبط المظهر والتوقيت الذي يناسبك أثناء التعلّم.
            </AppCardDescription>
          </AppCardHeader>
          <AppCardContent className="space-y-6">
            <div className="space-y-2">
              <p className="text-sm font-medium">مظهر الواجهة</p>
              <div className="grid grid-cols-2 gap-2" dir="rtl">
                {(
                  [
                    { value: "light", label: "فاتح", icon: Sun },
                    { value: "dark", label: "داكن", icon: Moon },
                  ] as const
                ).map((option) => {
                  const Icon = option.icon;
                  const selected = theme === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setThemePreference(option.value)}
                      aria-pressed={selected}
                      className={cn(
                        "flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors",
                        selected
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border text-muted-foreground hover:bg-accent",
                      )}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {option.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground">
                يُحفظ اختيار المظهر تلقائياً على هذا الجهاز.
              </p>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="student-timezone"
                className="flex items-center gap-2 text-sm font-medium"
              >
                <Globe2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                المنطقة الزمنية
              </label>
              <AppSelect
                value={timezone}
                onValueChange={(value) => setTimezoneDraft(value)}
              >
                <AppSelectTrigger id="student-timezone">
                  <AppSelectValue placeholder="اختر المنطقة الزمنية" />
                </AppSelectTrigger>
                <AppSelectContent>
                  {timezoneOptions.map((option) => (
                    <AppSelectItem key={option.value} value={option.value}>
                      {option.label}
                    </AppSelectItem>
                  ))}
                </AppSelectContent>
              </AppSelect>
              <p className="text-xs text-muted-foreground">
                تُستخدم لعرض مواعيد جلساتك بالتوقيت الصحيح.
              </p>
            </div>

            <div className="flex justify-end">
              <AppButton
                onClick={() => void saveSettings()}
                loading={updateSettings.isPending}
                disabled={!settingsDirty}
              >
                حفظ الإعدادات
              </AppButton>
            </div>
          </AppCardContent>
        </AppCard>

        <AppCard className="h-full">
          <AppCardHeader>
            <div className="flex items-center gap-2">
              <Bell className="h-5 w-5 text-primary" aria-hidden="true" />
              <AppCardTitle>تفضيلات الإشعارات</AppCardTitle>
            </div>
            <AppCardDescription>
              اختر القنوات التي تريد استلام كل نوع من الإشعارات من خلالها.
            </AppCardDescription>
          </AppCardHeader>
          <AppCardContent className="space-y-3">
            {STUDENT_NOTIFICATION_TYPES.map((item) => (
              <div
                key={item.type}
                className="space-y-3 rounded-lg border border-border p-3"
              >
                <div>
                  <p className="text-sm font-medium">{item.label}</p>
                  <p className="text-xs text-muted-foreground">{item.hint}</p>
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {CHANNELS.map((channel) => (
                    <label
                      key={channel.key}
                      className="flex items-center gap-2 text-xs text-muted-foreground"
                    >
                      <AppSwitch
                        checked={!!preferences[item.type]?.[channel.key]}
                        onCheckedChange={(enabled) =>
                          setChannel(item.type, channel.key, enabled)
                        }
                        aria-label={`${item.label} - ${channel.label}`}
                      />
                      {channel.label}
                    </label>
                  ))}
                </div>
              </div>
            ))}

            <p className="text-xs text-muted-foreground">
              تفعيل واتساب يعني موافقتك على استلام رسائل متعلقة بالجلسات على
              واتساب، ويمكنك إيقافها في أي وقت.
            </p>

            <div className="flex justify-end pt-1">
              <AppButton
                onClick={() => void savePreferences()}
                loading={updatePreferences.isPending}
              >
                حفظ تفضيلات الإشعارات
              </AppButton>
            </div>
          </AppCardContent>
        </AppCard>
      </div>
    </div>
  );
}
