"use client";

import { useState, useCallback, useEffect, useMemo } from "react";
import { Save, RotateCcw } from "lucide-react";
import {
  AppPage, AppPageHeader, AppDivider, AppButton,
  AppCard, AppCardHeader, AppCardTitle, AppCardDescription, AppCardContent,
} from "@/components/ui";
import { useActiveTenant } from "@/hooks/useActiveTenant";
import { useTenantStore } from "@/stores/tenant.store";
import { settingsService } from "@/features/settings/services";
import { generateThemeColors } from "@/lib/color";
import {
  BRAND_PRIMARY_DEFAULT,
  BRAND_SECONDARY_DEFAULT,
  normalizeHex,
} from "@/lib/brand";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/cn";

const HEX_COLOR = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const isValidHex = (value: string) => HEX_COLOR.test(value.trim());

/** generateThemeColors returns HSL triplets; CSS needs the hsl() wrapper. */
const previewColor = (value: string | undefined) =>
  value ? `hsl(${value})` : "transparent";

const PRESET_COLORS = [
  { primary: "#4F46E5", secondary: "#EEF2FF", label: "كحلي" },
  { primary: "#059669", secondary: "#ECFDF5", label: "أخضر" },
  { primary: "#DC2626", secondary: "#FEF2F2", label: "أحمر" },
  { primary: "#D97706", secondary: "#FFFBEB", label: "ذهبي" },
  { primary: "#7C3AED", secondary: "#F5F3FF", label: "بنفسجي" },
  { primary: "#0891B2", secondary: "#ECFEFF", label: "فيروزي" },
  { primary: "#E11D48", secondary: "#FFF1F2", label: "وردي" },
  { primary: "#2563EB", secondary: "#EFF6FF", label: "أزرق" },
];

function ColorPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <label className="block text-sm font-medium mb-2">{label}</label>
      <div className="flex items-center gap-3">
        <div className="relative">
          <input
            type="color"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            aria-label={label}
          />
          <div
            className="h-10 w-10 rounded-lg border-2 border-border shadow-sm cursor-pointer"
            style={{ backgroundColor: value }}
          />
        </div>
        <input
          type="text"
          value={value}
          onChange={(e) => {
            const v = e.target.value;
            if (/^#[0-9a-fA-F]{0,6}$/.test(v)) onChange(v);
          }}
          className="flex h-10 w-28 rounded-md border border-input bg-background px-3 py-2 text-sm font-mono shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          dir="ltr"
        />
      </div>
    </div>
  );
}

function AppearancePage() {
  const { tenant } = useActiveTenant();
  const setTenantSite = useTenantStore((s) => s.setTenantSite);
  const setDashboardColors = useTenantStore((s) => s.setDashboardColors);

  // This editor owns the DASHBOARD palette only (tenant `branding` settings).
  // `platformBranding` is the public website palette and must never be read or
  // written here — that was the source of the two colour systems mixing.
  const appliedColor = (value: string | null | undefined, fallback: string) =>
    value && isValidHex(value) ? normalizeHex(value) : fallback;

  const appearance = tenant?.branding as unknown as Record<string, unknown> | undefined;
  const storedPrimary = appliedColor(
    (appearance?.primary_color ?? appearance?.primaryColor) as string | null | undefined,
    BRAND_PRIMARY_DEFAULT,
  );
  const storedSecondary = appliedColor(
    (appearance?.secondary_color ?? appearance?.secondaryColor) as string | null | undefined,
    BRAND_SECONDARY_DEFAULT,
  );

  const [primary, setPrimary] = useState(storedPrimary);
  const [secondary, setSecondary] = useState(storedSecondary);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  // Re-sync the pickers when the authoritative colors arrive (bootstrap is
  // async) or after a save/reset. Typing only changes local state.
  useEffect(() => {
    setPrimary(storedPrimary);
    setSecondary(storedSecondary);
  }, [storedPrimary, storedSecondary]);

  // Live preview: update ONLY the dashboard palette in the store. The public
  // site keeps the colors configured in "الشعار واسم المنصة" (branding page).
  const applyLive = useCallback(
    (p: string, s: string) => {
      if (!isValidHex(p) || !isValidHex(s)) return;
      setDashboardColors({
        primary_color: normalizeHex(p),
        secondary_color: normalizeHex(s),
      });
    },
    [setDashboardColors],
  );

  const changePrimary = useCallback(
    (value: string) => {
      setPrimary(value);
      applyLive(value, secondary);
    },
    [applyLive, secondary],
  );

  const changeSecondary = useCallback(
    (value: string) => {
      setSecondary(value);
      applyLive(primary, value);
    },
    [applyLive, primary],
  );

  const handleSave = useCallback(async () => {
    if (!isValidHex(primary) || !isValidHex(secondary)) {
      toast.error("أدخل لونًا صحيحًا بصيغة #RRGGBB أو #RGB");
      return;
    }

    const primaryColor = normalizeHex(primary);
    const secondaryColor = normalizeHex(secondary);
    setSaving(true);
    try {
      // updateSite writes the dashboard palette into tenant_settings.branding.
      // It no longer mirrors into platform_branding, so the public website is
      // untouched by this save.
      await settingsService.updateSite({
        primary_color: primaryColor,
        secondary_color: secondaryColor,
      });
      setTenantSite({
        name: tenant?.name ?? "",
        favicon: tenant?.branding?.favicon ?? null,
        primary_color: primaryColor,
        secondary_color: secondaryColor,
      });
      setDashboardColors({ primary_color: primaryColor, secondary_color: secondaryColor });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {
      toast.error("تعذّر حفظ الألوان، حاول مرة أخرى");
    } finally {
      setSaving(false);
    }
  }, [primary, secondary, setDashboardColors, setTenantSite, tenant]);

  const handleReset = useCallback(async () => {
    setSaving(true);
    try {
      await settingsService.updateSite({
        primary_color: null,
        secondary_color: null,
      });
      setTenantSite({
        name: tenant?.name ?? "",
        favicon: tenant?.branding?.favicon ?? null,
        primary_color: null,
        secondary_color: null,
      });
      setDashboardColors({ primary_color: null, secondary_color: null });
      // Dashboard falls back to its own defaults, never to the public site
      // palette, so resetting here cannot change the website colors.
      setPrimary(BRAND_PRIMARY_DEFAULT);
      setSecondary(BRAND_SECONDARY_DEFAULT);
    } catch {
      toast.error("تعذّر إعادة التعيين، حاول مرة أخرى");
    } finally {
      setSaving(false);
    }
  }, [setDashboardColors, setTenantSite, tenant]);

  const handlePreset = useCallback(
    (p: string, s: string) => {
      setPrimary(p);
      setSecondary(s);
      applyLive(p, s);
    },
    [applyLive],
  );

  const preview = useMemo(
    () =>
      generateThemeColors(
        isValidHex(primary) ? normalizeHex(primary) : BRAND_PRIMARY_DEFAULT,
        isValidHex(secondary) ? normalizeHex(secondary) : BRAND_SECONDARY_DEFAULT,
        false,
      ),
    [primary, secondary],
  );

  return (
    <AppPage maxWidth="lg">
      <AppPageHeader
        title="مظهر لوحة التحكم"
        description="اختر اللونين الأساسي والثانوي لتلوين لوحة المدير ولوحة المدرّب وصفحة تسجيل الدخول للمنشأة فقط — لا يؤثران على الموقع العام"
      />
      <AppDivider className="mb-8" />

      <div className="space-y-8">
        {/* Color Pickers */}
        <AppCard>
          <AppCardHeader>
            <AppCardTitle>الألوان المخصصة</AppCardTitle>
            <AppCardDescription>
              تُطبَّق هذه الألوان على /teacher/* و/instructor/* و/tenant-login فقط. ألوان الموقع العام تُضبط من صفحة «الشعار واسم المنصة» ولا تتأثر هنا.
            </AppCardDescription>
          </AppCardHeader>
          <AppCardContent className="space-y-6">
            <ColorPicker
              label="اللون الأساسي"
              value={primary}
              onChange={changePrimary}
            />
            <ColorPicker
              label="اللون الثانوي"
              value={secondary}
              onChange={changeSecondary}
            />
          </AppCardContent>
        </AppCard>

        {/* Presets */}
        <AppCard>
          <AppCardHeader>
            <AppCardTitle>باقات ألوان جاهزة</AppCardTitle>
            <AppCardDescription>اختر من الباقات الجاهزة للبدء السريع</AppCardDescription>
          </AppCardHeader>
          <AppCardContent>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {PRESET_COLORS.map((preset) => (
                <button
                  key={preset.label}
                  onClick={() => handlePreset(preset.primary, preset.secondary)}
                  className={cn(
                    "flex flex-col items-center gap-2 rounded-xl border-2 p-3 transition-all hover:shadow-md",
                    primary === preset.primary && secondary === preset.secondary
                      ? "border-studio-accent ring-2 ring-studio-accent/30"
                      : "border-transparent hover:border-border",
                  )}
                >
                  <div className="flex gap-1.5">
                    <div
                      className="h-8 w-8 rounded-lg shadow-sm"
                      style={{ backgroundColor: preset.primary }}
                    />
                    <div
                      className="h-8 w-8 rounded-lg shadow-sm"
                      style={{ backgroundColor: preset.secondary }}
                    />
                  </div>
                  <span className="text-xs font-medium">{preset.label}</span>
                </button>
              ))}
            </div>
          </AppCardContent>
        </AppCard>

        {/* Live Preview */}
        <AppCard>
          <AppCardHeader>
            <AppCardTitle>معاينة حية</AppCardTitle>
            <AppCardDescription>شكل لوحة التحكم بعد التطبيق — ويتغيّر فورًا مع اختيارك للونين</AppCardDescription>
          </AppCardHeader>
          <AppCardContent>
            <div className="overflow-hidden rounded-xl border border-studio-border">
              {/* Preview header */}
              <div
                className="flex h-12 items-center gap-2 border-b px-4"
                style={{ backgroundColor: previewColor(preview["--studio-glass-toolbar"]), borderColor: previewColor(preview["--studio-glass-toolbar-border"]), color: previewColor(preview["--studio-glass-toolbar-fg"]) }}
              >
                <div className="flex items-center gap-2">
                  <div
                    className="h-6 w-6 rounded-md"
                    style={{ backgroundColor: previewColor(preview["--studio-navbar-contrast"]), color: previewColor(preview["--studio-navbar"]) }}
                  />
                  <span className="text-sm font-semibold">
                    الأكاديمية
                  </span>
                </div>
                <div className="flex-1" />
                <div className="flex gap-1.5">
                  <div className="h-6 w-6 rounded-full" style={{ backgroundColor: previewColor(preview["--studio-glass-toolbar-soft"]) }} />
                  <div className="h-6 w-6 rounded-full" style={{ backgroundColor: previewColor(preview["--studio-navbar-contrast"]), color: previewColor(preview["--studio-navbar"]) }} />
                </div>
              </div>

              <div className="flex" style={{ backgroundColor: previewColor(preview["--studio-bg"]) }}>
                {/* Preview sidebar */}
                <div
                  className="flex w-20 flex-col gap-2 p-3"
                  style={{ backgroundColor: previewColor(preview["--studio-glass-sidebar"]) }}
                >
                  {[1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className="h-2 rounded"
                      style={{ backgroundColor: previewColor(i === 1 ? preview["--studio-accent"] : preview["--studio-sidebar-hover"]) }}
                    />
                  ))}
                </div>

                {/* Preview content */}
                <div className="flex-1 space-y-3 p-4">
                  <div
                    className="h-3 w-1/2 rounded"
                    style={{ backgroundColor: previewColor(preview["--tenant-fg"]) }}
                  />
                  <div
                    className="grid grid-cols-3 gap-3"
                  >
                    {[1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="rounded-lg p-4"
                        style={{ backgroundColor: previewColor(preview["--studio-surface"]), borderColor: previewColor(preview["--studio-border"]), borderWidth: 1 }}
                      >
                        <div
                          className="mb-2 h-3 w-1/2 rounded"
                          style={{ backgroundColor: previewColor(preview["--studio-muted"]) }}
                        />
                        <div
                          className="h-2 w-3/4 rounded"
                          style={{ backgroundColor: previewColor(preview["--studio-muted"]) }}
                        />
                      </div>
                    ))}
                  </div>
                  <div
                    className="h-10 w-24 rounded-lg"
                    style={{ backgroundColor: previewColor(preview["--studio-accent"]) }}
                  />
                </div>
              </div>
            </div>
          </AppCardContent>
        </AppCard>

        {/* Actions */}
        <div className="flex items-center justify-between gap-4">
          <AppButton variant="outline" onClick={handleReset} disabled={saving}>
            <RotateCcw className="h-4 w-4 ms-1" /> إعادة تعيين
          </AppButton>
          <AppButton onClick={handleSave} loading={saving}>
            <Save className="h-4 w-4 ms-1" /> {saved ? "تم الحفظ" : "حفظ التغييرات"}
          </AppButton>
        </div>
      </div>
    </AppPage>
  );
}

export default AppearancePage;
