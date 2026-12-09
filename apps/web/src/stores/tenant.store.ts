"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { safeBrowserStorage } from "@/lib/safe-storage";
import { addApiRequestContextReader } from "@/services/api/request-context";
import type {
  ActiveTenant,
  Membership,
  Permission,
  Role,
  Ability,
  NavigationItem,
} from "@/types/tenant.types";
import type { AuthBranding } from "@/types/auth.types";
import type { TenantBranding } from "@/features/tenant-bootstrap/types";
import {
  normalizeStudentFieldConfig,
  type StudentFieldConfig,
} from "@/features/student-fields";

export type BootstrapStatus =
  | "idle"
  | "loading"
  | "resolved"
  | "not-found"
  | "error";

/**
 * The teacher appearance colors arrive in two different key shapes depending on
 * the bootstrap source: `auth/me` returns snake_case (`primary_color`) while the
 * public `by-domain` endpoint returns camelCase (`primaryColor`). Consumers
 * (the dashboard, the tenant login page, the appearance editor) read a mix of
 * both shapes. Normalize any branding payload into a single shape that always
 * carries *both* keys so the control-panel theme never drops to defaults on a
 * refresh just because one bootstrap source happened to use the other casing.
 */
function normalizeBranding(branding: unknown): Record<string, unknown> | null {
  if (!branding || typeof branding !== "object") return (branding as null) ?? null;
  const b = branding as Record<string, unknown>;
  const primary = (b.primary_color ?? b.primaryColor ?? null) as string | null;
  const secondary = (b.secondary_color ?? b.secondaryColor ?? null) as string | null;
  return {
    ...b,
    primary_color: primary,
    primaryColor: primary,
    secondary_color: secondary,
    secondaryColor: secondary,
  };
}

/** The font is platform-wide, so every branding copy must carry the same value. */
function withPlatformFont(
  branding: TenantBranding | null,
  font: string | null,
): TenantBranding {
  return {
    logo: null,
    favicon: null,
    primaryColor: null,
    secondaryColor: null,
    accentColor: null,
    darkLogo: null,
    lightLogo: null,
    logoType: null,
    logoIcon: null,
    logoImage: null,
    ...(branding ?? {}),
    font,
  } as TenantBranding;
}

interface TenantState {
  activeTenant: ActiveTenant | null;
  membership: Membership | null;
  roles: Role[];
  permissions: Permission[];
  abilities: Ability | null;
  navigation: NavigationItem[];

  domain: string | null;
  subdomain: string | null;
  branding: TenantBranding | null;
  /** Platform-level brand colors (the "platform colors" field). Distinct from
   *  `branding`, which is the teacher appearance applied only to the teacher
   *  dashboard and login. */
  platformBranding: TenantBranding | null;
  /** Public Google OAuth client ID for this tenant (from by-domain/bootstrap). */
  googleClientId: string | null;
  /** Optional student-account fields enabled on this platform. */
  studentFields: StudentFieldConfig | null;
  bootstrapStatus: BootstrapStatus;
  bootstrapError: string | null;
  /** Font changed in this session — bootstrap refreshes keep our newer value. */
  fontOverridden: boolean;
  /** Student fields saved in this session — stale SSR/bootstrap payloads must
   *  not re-enable a field the admin just switched off. */
  studentFieldsOverridden: boolean;

  setActiveTenant: (tenant: ActiveTenant | null) => void;
  setTenantSite: (site: {
    name: string;
    favicon: string | null;
    logo_type?: string | null;
    logo_icon?: string | null;
    logo_image?: string | null;
    font?: string | null;
    primary_color?: string | null;
    secondary_color?: string | null;
  }) => void;
  /** Apply the font to every branding copy at once so all shells see it live. */
  setTenantFont: (font: string | null) => void;
  setTenantContext: (context: {
    tenant: ActiveTenant;
    membership: Membership;
    roles: Role[];
    permissions: Permission[];
    abilities: Ability;
    navigation: NavigationItem[];
  }) => void;
  /** Updates only the platform-level brand colors (the public-site theme). */
  setPlatformBranding: (branding: Partial<TenantBranding>) => void;
  /** Public Google OAuth client id for the current tenant domain. */
  setGoogleClientId: (clientId: string | null) => void;
  /** Update the enabled student fields after an admin saves the settings. */
  setStudentFields: (fields: StudentFieldConfig) => void;
  /** Updates only the dashboard appearance colors (الألوان المخصصة) used by
   *  the teacher/admin/instructor shells. Never touches platformBranding. */
  setDashboardColors: (colors: {
    primary_color?: string | null;
    secondary_color?: string | null;
  }) => void;
  setTenantBootstrap: (data: {
    id: number;
    name: string;
    slug: string;
    domain: string;
    status: string;
    feature_flags?: {
      has_instructors?: boolean;
      has_blog?: boolean;
      has_services?: boolean;
      has_wallet?: boolean;
      has_regional_pricing?: boolean;
      has_educational_stages?: boolean;
      has_educational_subjects?: boolean;
      has_projects?: boolean;
    } | null;
    branding: TenantBranding;
    platformBranding?: TenantBranding | null;
    googleClientId?: string | null;
    student_fields?: Partial<StudentFieldConfig> | null;
    subdomain?: string | null;
  }) => void;
  setBootstrapStatus: (status: BootstrapStatus) => void;
  setBootstrapError: (error: string | null) => void;
  clear: () => void;
}

export const useTenantStore = create<TenantState>()(
  persist(
    (set) => ({
    activeTenant: null,
    membership: null,
    roles: [],
    permissions: [],
    abilities: null,
    navigation: [],

    domain: null,
    subdomain: null,
    branding: null,
    platformBranding: null,
    googleClientId: null,
    studentFields: null,
    bootstrapStatus: "idle",
    bootstrapError: null,
    fontOverridden: false,
    studentFieldsOverridden: false,

    setActiveTenant: (tenant) => set(() => ({
      activeTenant: tenant,
      // Keep the request context in sync with the authoritative tenant payload;
      // this field is persisted separately and otherwise can outlive a domain switch.
      domain: tenant?.domain ?? null,
      subdomain: null,
    })),

    setTenantSite: ({ name, favicon, logo_type, logo_icon, logo_image, font, primary_color, secondary_color }) =>
      set((state) => {
        const brandingBase = state.activeTenant?.branding ?? {
          logo: null,
          favicon: null,
          primary_color: null,
          secondary_color: null,
          accent_color: null,
          font: null,
          dark_logo: null,
          light_logo: null,
        };

        const mergedBranding: AuthBranding = {
          ...brandingBase,
          favicon,
          ...(logo_type !== undefined && { logo_type }),
          ...(logo_icon !== undefined && { logo_icon }),
          ...(logo_image !== undefined && { logo_image }),
          ...(font !== undefined && { font }),
          ...(primary_color !== undefined && { primary_color }),
          ...(secondary_color !== undefined && { secondary_color }),
        };

        const activeTenant = state.activeTenant
          ? {
              ...state.activeTenant,
              name,
              branding: normalizeBranding(mergedBranding) as unknown as AuthBranding,
            }
          : null;

        return {
          activeTenant,
          branding: state.branding
            ? (normalizeBranding({
                ...state.branding,
                favicon,
                ...(logo_type !== undefined && { logoType: logo_type }),
                ...(logo_icon !== undefined && { logoIcon: logo_icon }),
                ...(logo_image !== undefined && { logoImage: logo_image }),
                ...(font !== undefined && { font }),
                ...(primary_color !== undefined && { primaryColor: primary_color }),
                ...(secondary_color !== undefined && { secondaryColor: secondary_color }),
              }) as unknown as TenantBranding)
            : state.branding,
          // `platformBranding` is what the public site and the other shells
          // read; keeping its font in sync is what makes the choice global.
          // Don't create an empty palette when none was bootstrapped yet.
          ...(font !== undefined && state.platformBranding
            ? { platformBranding: withPlatformFont(state.platformBranding, font) }
            : {}),
        };
      }),

    setTenantFont: (font) =>
      set((state) => ({
        activeTenant: state.activeTenant
          ? {
              ...state.activeTenant,
              branding: normalizeBranding({
                ...(state.activeTenant.branding ?? {}),
                font,
              }) as unknown as AuthBranding,
            }
          : null,
        branding: state.branding
          ? (normalizeBranding({ ...state.branding, font }) as unknown as TenantBranding)
          : state.branding,
        platformBranding: state.platformBranding
          ? withPlatformFont(state.platformBranding, font)
          : state.platformBranding,
        fontOverridden: true,
      })),

    setTenantContext: ({ tenant, membership, roles, permissions, abilities, navigation }) =>
      set((state) => {
        const activeTenant = tenant
          ? { ...tenant, branding: normalizeBranding(tenant.branding) as unknown as AuthBranding }
          : tenant;

        // Per-tenant platform branding from the login/auth response. After the
        // multi-tenancy fix each tenant has its OWN branding, so when a teacher
        // logs into their tenant we must apply that tenant's platform branding
        // and never keep a previously-loaded tenant's colors. `platform_branding`
        // on the tenant object is the public-site theme; `branding` is the
        // teacher appearance and is intentionally NOT used here.
        const tenantPlatformBranding =
          (activeTenant as Record<string, unknown> | null)?.["platform_branding"] ??
          (activeTenant as Record<string, unknown> | null)?.["platformBranding"] ??
          null;

        return {
          activeTenant,
          // Auth context is authoritative. Keep the persisted request hint aligned
          // so a later request cannot use a tenant from a previous domain.
          domain: tenant?.domain ?? null,
          subdomain: null,
          membership,
          roles,
          permissions,
          abilities,
          navigation,
          studentFields: state.studentFieldsOverridden
            ? state.studentFields
            : tenant?.student_fields
              ? normalizeStudentFieldConfig(tenant.student_fields)
              : state.studentFields,
          ...(tenantPlatformBranding
            ? {
                platformBranding: normalizeBranding(
                  tenantPlatformBranding,
                ) as unknown as TenantBranding,
              }
            : {}),
        };
      }),

    setTenantBootstrap: (data) =>
      set((state) => {
        const prev = state.activeTenant?.branding;
        const incoming = data.branding;
        // The auth/me `branding` payload is snake_case at runtime (`primary_color`)
        // while the public `by-domain` payload is camelCase (`primaryColor`).
        // Read both shapes defensively.
        const raw = incoming as unknown as Record<string, unknown>;

        // Preserve the previously-applied brand colors if the incoming payload
        // doesn't carry them (e.g. a bootstrap source with null branding), so a
        // re-bootstrap can never reset the control-panel colors to defaults.
        // Accept both snake_case (auth/me `getBranding`) and camelCase
        // (public `by-domain`) key shapes.
        const primaryColor =
          (incoming.primaryColor as string | undefined) ??
          (raw["primary_color"] as string | undefined) ??
          prev?.primary_color ??
          null;
        const secondaryColor =
          (incoming.secondaryColor as string | undefined) ??
          (raw["secondary_color"] as string | undefined) ??
          prev?.secondary_color ??
          null;

        // A font changed in the current session is newer than any SSR payload;
        // never let a re-bootstrap put the old font back.
        const liveFont = state.platformBranding?.font ?? prev?.font ?? null;

        return {
          activeTenant: {
            id: data.id,
            name: data.name,
            slug: data.slug,
            status: data.status,
            domain: data.domain,
            feature_flags: data.feature_flags ?? state.activeTenant?.feature_flags ?? null,
            branding: normalizeBranding({
              logo: incoming.logo ?? prev?.logo ?? null,
              favicon: incoming.favicon ?? prev?.favicon ?? null,
              primary_color: primaryColor,
              secondary_color: secondaryColor,
              accent_color: incoming.accentColor ?? prev?.accent_color ?? null,
              font: state.fontOverridden ? liveFont : (incoming.font ?? prev?.font ?? null),
              dark_logo: incoming.darkLogo ?? prev?.dark_logo ?? null,
              light_logo: incoming.lightLogo ?? prev?.light_logo ?? null,
              logo_type: incoming.logoType ?? prev?.logo_type ?? null,
              logo_icon: incoming.logoIcon ?? prev?.logo_icon ?? null,
              logo_image: incoming.logoImage ?? prev?.logo_image ?? null,
              domain: data.domain,
            }) as unknown as AuthBranding,
          },
          domain: data.domain,
          subdomain: data.subdomain ?? null,
          branding: normalizeBranding({
            ...incoming,
            primaryColor,
            secondaryColor,
            ...(state.fontOverridden ? { font: liveFont } : {}),
          }) as unknown as TenantBranding,
          googleClientId: data.googleClientId ?? null,
          studentFields: state.studentFieldsOverridden
            ? state.studentFields
            : data.student_fields
              ? normalizeStudentFieldConfig(data.student_fields)
              : (state.studentFields ?? normalizeStudentFieldConfig()),
          bootstrapStatus: "resolved",
          bootstrapError: null,
        };
      }),

    setBootstrapStatus: (status) => set({ bootstrapStatus: status }),

    setGoogleClientId: (clientId) =>
      set({ googleClientId: clientId?.trim() || null }),

    setStudentFields: (fields) =>
      set({
        studentFields: normalizeStudentFieldConfig(fields),
        studentFieldsOverridden: true,
      }),

    setPlatformBranding: (branding) =>
      set((state) => ({
        platformBranding: {
          ...(state.platformBranding ?? {
            logo: null,
            favicon: null,
            primaryColor: null,
            secondaryColor: null,
            accentColor: null,
            font: null,
            darkLogo: null,
            lightLogo: null,
            logoType: null,
            logoIcon: null,
            logoImage: null,
          }),
          ...branding,
        } as TenantBranding,
      })),

    setDashboardColors: ({ primary_color, secondary_color }) =>
      set((state) => {
        const apply = (branding: unknown) => {
          const base = (branding ?? {}) as Record<string, unknown>;
          return normalizeBranding({
            ...base,
            ...(primary_color !== undefined && { primary_color, primaryColor: primary_color }),
            ...(secondary_color !== undefined && {
              secondary_color,
              secondaryColor: secondary_color,
            }),
          });
        };

        return {
          activeTenant: state.activeTenant
            ? {
                ...state.activeTenant,
                branding: apply(state.activeTenant.branding) as unknown as AuthBranding,
              }
            : state.activeTenant,
          branding: state.branding
            ? (apply(state.branding) as unknown as TenantBranding)
            : state.branding,
        };
      }),

    setBootstrapError: (error) => set({ bootstrapError: error }),

    clear: () =>
      set({
        activeTenant: null,
        membership: null,
        roles: [],
        permissions: [],
        abilities: null,
        navigation: [],
        domain: null,
        subdomain: null,
        branding: null,
        // نحافظ على platformBranding في الذاكرة بعد تسجيل الخروج عشان الموقع
        // العام يفضل بلونه الصح فوراً من غير flicker. مش متخزّن في localStorage
        // لأنه خاص بكل دومين وبيتقرأ من سياق السيرفر/API في كل تحميل.
        googleClientId: null,
        studentFields: null,
        bootstrapStatus: "idle",
        bootstrapError: null,
        fontOverridden: false,
        studentFieldsOverridden: false,
      }),
    }),
    {
      name: "tenant-state",
      storage: createJSONStorage(() => safeBrowserStorage),
      // `platformBranding` is per-tenant and always resolved from the server
      // context (or the by-domain endpoint). Persisting it globally let a
      // stale value from another domain win after hydration and swap the
      // navbar logo/colors. Ignore any previously persisted copy as well.
      merge: (persisted, current) => ({
        ...current,
        ...(persisted as Partial<TenantState>),
        platformBranding: null,
        googleClientId: null,
      }),
      partialize: (state) => ({
        activeTenant: state.activeTenant,
        membership: state.membership,
        roles: state.roles,
        permissions: state.permissions,
        abilities: state.abilities,
        navigation: state.navigation,
        domain: state.domain,
        subdomain: state.subdomain,
        branding: state.branding,
      }),
    },
  ),
);

// Provide tenant request context lazily to the API layer at request time.
// Registered from the store itself so axios.ts never has to import Zustand
// (see services/api/request-context.ts).
addApiRequestContextReader(() => ({
  tenantId: useTenantStore.getState().activeTenant?.id?.toString() ?? null,
  tenantDomain: useTenantStore.getState().domain ?? null,
}));
