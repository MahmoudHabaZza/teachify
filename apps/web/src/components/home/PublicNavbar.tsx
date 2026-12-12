"use client";

import { useState, useCallback, useEffect, useMemo, useRef, useContext } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  Sun, Moon, LogIn,
  Sparkles, ChevronLeft, User,
  LogOut, Settings, ChevronDown, KeyRound, Wallet, CreditCard, Loader2, Search,
  LayoutDashboard,
} from "lucide-react";
import { useUiStore } from "@/stores/ui.store";
import { useActiveTenant } from "@/hooks/useActiveTenant";
import { usePlatformBranding } from "@/hooks/usePlatformBranding";
import { useAuthStore } from "@/stores/auth.store";
import { AppNotificationBellLive } from "@/components/ui/AppNotificationBellLive";
import { useTenantStore } from "@/stores/tenant.store";
import { AuthContext } from "@/providers/AuthProvider";
import type { PublicRegisterResponse } from "@/features/auth/services/public-register.service";
import { CourseSearchDialog } from "@/features/course-catalog/components/CourseSearchDialog";
import { cn } from "@/lib/cn";
import { LocaleSwitcher } from "@/components/locale/LocaleSwitcher";
import { NavbarLogo } from "@/components/home/NavbarLogo";
import { usePublicNavLinks, type PublicNavLink } from "@/components/home/usePublicNavLinks";
import { resolveNavbarLogo } from "@/features/settings/utils/navbar-logo";
import { routes } from "@/constants/routes";

const PublicRegisterCard = dynamic(
  () => import("@/features/auth/components/PublicRegisterCard").then((m) => m.PublicRegisterCard),
  { ssr: false },
);

const RegisterSuccessOverlay = dynamic(
  () => import("@/features/auth/components/PublicRegisterCard").then((m) => m.RegisterSuccessOverlay),
  { ssr: false },
);

const PublicLoginCard = dynamic(
  () => import("@/features/auth/components/PublicLoginCard").then((m) => m.PublicLoginCard),
  { ssr: false },
);

const ChangePasswordModal = dynamic(
  () => import("@/features/auth/components/ChangePasswordModal").then((m) => m.ChangePasswordModal),
  { ssr: false },
);

const StudentProfileDrawer = dynamic(
  () => import("@/features/student-profile/components/StudentProfileDrawer").then((m) => m.StudentProfileDrawer),
  { ssr: false },
);

const WalletBalanceBadge = dynamic(
  () => import("@/features/wallet/components/WalletBalanceBadge").then((m) => m.WalletBalanceBadge),
  { ssr: false, loading: WalletBalanceBadgeFallback },
);

const RechargeWalletModal = dynamic(
  () => import("@/features/wallet/components/RechargeWalletModal").then((m) => m.RechargeWalletModal),
  { ssr: false },
);

const OnlineRechargeModal = dynamic(
  () => import("@/features/wallet/components/OnlineRechargeModal").then((m) => m.OnlineRechargeModal),
  { ssr: false },
);

const primary = "var(--brand-primary)";
const secondary = "var(--brand-secondary)";

const STUDENT_PROFILE_QUERY_KEY = ["student-profile", "profile"];

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

let walletBadgeOnClick: (() => void) | null = null;

function WalletBalanceBadgeFallback(): React.ReactNode {
  return (
    <button
      type="button"
      title="رصيد المحفظة"
      aria-label="رصيد المحفظة"
      onClick={() => walletBadgeOnClick?.()}
      className="group relative flex h-8 items-center gap-1.5 rounded-full px-2.5 opacity-60"
      style={{ border: "1px solid var(--brand-secondary)" }}
    >
      <span
        className="flex h-5 w-5 items-center justify-center rounded-full"
        style={{ background: "var(--brand-primary)" }}
      >
        <Wallet className="h-3 w-3 text-[var(--brand-primary-contrast)]" />
      </span>
      <Loader2 className="h-3.5 w-3.5 animate-spin" style={{ color: primary }} />
    </button>
  );
}

function ThemeBtn() {
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  // Both icons stay mounted and CSS (`.dark` on <html>) decides which one is
  // visible. Rendering a single icon from the persisted Zustand theme made the
  // server HTML (always "light") disagree with the first client render (stored
  // "dark"), replaying .home-icon-swap ~0.5s after every page load. The swap
  // animation is now tied to an actual click, never to hydration.
  const [toggleCount, setToggleCount] = useState(0);

  return (
    <button
      type="button"
      onClick={() => {
        setToggleCount((count) => count + 1);
        toggleTheme();
      }}
      className="relative flex h-8 w-8 items-center justify-center rounded-xl transition-transform duration-300 hover:scale-110 active:scale-90 group sm:h-9 sm:w-9 lg:h-10 lg:w-10 lg:rounded-2xl"
      aria-label="تبديل وضع العرض"
      title="تبديل وضع العرض"
    >
      {/* Default border */}
      <span
        className="absolute inset-0 rounded-xl lg:rounded-2xl"
        style={{
          boxShadow: `inset 0 0 0 1px hsl(var(--border))`,
        }}
      />
      {/* Hover: bg = secondary, border = primary */}
      <span
        className="absolute inset-0 rounded-xl opacity-0 group-hover:opacity-100 transition-all duration-300 lg:rounded-2xl"
        style={{
          backgroundColor: secondary,
          border: `3px solid var(--brand-primary)`,
          boxShadow: `0 0 24px rgba(0,0,0,0.251)`,
        }}
      />
      <span
        key={toggleCount}
        className={cn(
          "relative z-10 group-hover:text-[var(--brand-secondary-contrast)] transition-colors duration-300",
          toggleCount > 0 && "home-icon-swap",
        )}
      >
        <Moon className="hidden h-4 w-4 dark:block lg:h-[18px] lg:w-[18px]" aria-hidden="true" />
        <Sun className="h-4 w-4 dark:hidden lg:h-[18px] lg:w-[18px]" aria-hidden="true" />
      </span>
    </button>
  );
}

function NavLinkItem({
  href, label, icon: Icon, isActive, onClick,
}: {
  href: string; label: string; icon: PublicNavLink["icon"];
  isActive: boolean; onClick: (e: React.MouseEvent<HTMLAnchorElement>) => void;
}) {
  return (
    <Link href={href} onClick={onClick} className="group relative">
      <div
        className="relative flex items-center gap-2.5 rounded-2xl px-4 py-2.5 text-sm font-medium transition-all duration-300 hover:scale-105 active:scale-95"
      >
        {isActive ? (
          <>
            <span
              className="absolute inset-0 rounded-2xl"
              style={{
                backgroundColor: primary,
                boxShadow: `0 4px 24px rgba(0,0,0,0.314)`,
              }}
            />
            <span
              className="absolute -inset-[3px] rounded-[18px] opacity-0 group-hover:opacity-100 transition-opacity duration-300"
              style={{ border: `3px solid var(--brand-secondary)`, boxShadow: `0 0 24px rgba(0,0,0,0.314)` }}
            />
          </>
        ) : (
          <span
            className="absolute inset-0 rounded-2xl opacity-0 group-hover:opacity-100 transition-all duration-300"
            style={{
              backgroundColor: secondary,
              border: `3px solid var(--brand-primary)`,
              boxShadow: `0 0 24px rgba(0,0,0,0.251)`,
            }}
          />
        )}
        <Icon className={cn(
          "h-4 w-4 relative z-10 transition-all duration-300",
          isActive ? "text-[var(--brand-primary-contrast)]" : "text-muted-foreground/70 group-hover:text-[var(--brand-secondary-contrast)] group-hover:scale-110",
        )} />
        <span className={cn(
          "relative z-10 transition-colors duration-300",
          isActive ? "text-[var(--brand-primary-contrast)]" : "text-muted-foreground/70 group-hover:text-[var(--brand-secondary-contrast)]",
        )}>{label}</span>
      </div>
    </Link>
  );
}

export function PublicNavbar() {
  const theme = useUiStore((s) => s.theme);
  const { tenant } = useActiveTenant();
  const visibleNavLinks = usePublicNavLinks();
  const walletEnabled = tenant !== null && tenant.feature_flags?.has_wallet !== false;
  const pathname = usePathname();
  const router = useRouter();
  const auth = useContext(AuthContext);
  const [activeSection, setActiveSection] = useState("/");

  const [registerOpen, setRegisterOpen] = useState(false);
  const [registerSuccess, setRegisterSuccess] = useState(false);
  const [registeredName, setRegisteredName] = useState("");
  const [loginOpen, setLoginOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const [studentRegistered, setStudentRegistered] = useState<{
    name: string;
    token: string;
    refreshToken?: string | null;
    avatar?: string | null;
  } | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const stored = localStorage.getItem("public-register-state");
      return stored ? JSON.parse(stored) as { name: string; token: string; refreshToken?: string | null; avatar?: string | null } : null;
    } catch {
      return null;
    }
  });

  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [profileDrawerOpen, setProfileDrawerOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [rechargeWalletOpen, setRechargeWalletOpen] = useState(false);
  const [onlineRechargeOpen, setOnlineRechargeOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    walletBadgeOnClick = () => setRechargeWalletOpen(true);
  }, [setRechargeWalletOpen]);

  // Ctrl/Cmd+K toggles the course search dialog from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Allow the mobile secondary nav's search button to open the same dialog.
  useEffect(() => {
    const onSearchRequest = () => setSearchOpen(true);
    window.addEventListener("public-search-request", onSearchRequest);
    return () => window.removeEventListener("public-search-request", onSearchRequest);
  }, []);

  const setAuthTokens = useAuthStore((s) => s.setTokens);
  const setAuthUser = useAuthStore((s) => s.setUser);
  const authUser = useAuthStore((s) => s.user);
  const setTenantContext = useTenantStore((s) => s.setTenantContext);
  const clearAuth = useAuthStore((s) => s.clear);

  // The home page runs without AuthProvider, so the auth store is only populated
  // when the user logs in/registers on this page. After a reload, `public-register-state`
  // is the source of truth — seed the auth store (token + user) from it so tenant API
  // calls (profile, avatar, wallet) carry a Bearer token and currentUser stays non-null.
  useEffect(() => {
    if (!studentRegistered) return;
    const current = useAuthStore.getState();
    if (studentRegistered.token && !current.accessToken) {
      setAuthTokens(studentRegistered.token, current.refreshToken ?? studentRegistered.refreshToken ?? "");
    }
    if (!current.user && (studentRegistered.name || studentRegistered.avatar)) {
      setAuthUser({
        id: 0,
        name: studentRegistered.name ?? "",
        email: "",
        avatar: studentRegistered.avatar ?? null,
        is_platform_super_admin: false,
      });
    }
  }, [studentRegistered, setAuthTokens, setAuthUser]);

  // The home page runs without AuthProvider, so the auth store is only populated
  // when the user logs in/registers on this page. On authenticated routes (e.g.
  // the student dashboard) the AuthProvider session is available instead.
  const authSessionActive = !!auth && !!authUser;
  const isLoggedIn = !!studentRegistered || authSessionActive;
  const sessionName = studentRegistered?.name ?? authUser?.name ?? "";
  const sessionAvatar = studentRegistered?.avatar ?? authUser?.avatar ?? null;

  const handleLogout = useCallback(() => {
    if (auth) {
      setProfileDropdownOpen(false);
      setStudentRegistered(null);
      try {
        localStorage.removeItem("public-register-state");
      } catch {
        // ignore storage errors
      }
      void auth.logout();
      return;
    }
    setStudentRegistered(null);
    localStorage.removeItem("public-register-state");
    clearAuth();
    setProfileDropdownOpen(false);
    queryClient.removeQueries({ queryKey: STUDENT_PROFILE_QUERY_KEY });
  }, [auth, clearAuth, queryClient]);

  // The student API layer clears `public-register-state` when it can no longer
  // refresh a 401 (the tokens were revoked by a login on /tenant-login and no
  // valid replacement exists). Sync the navbar back to a logged-out state then.
  useEffect(() => {
    const onSessionExpired = () => {
      setStudentRegistered(null);
      setProfileDropdownOpen(false);
      queryClient.removeQueries({ queryKey: STUDENT_PROFILE_QUERY_KEY });
    };
    window.addEventListener("public-session-expired", onSessionExpired);
    return () => window.removeEventListener("public-session-expired", onSessionExpired);
  }, [queryClient]);

  useEffect(() => {
    const onPublicAuthUpdated = () => {
      try {
        const stored = localStorage.getItem("public-register-state");
        setStudentRegistered(
          stored
            ? (JSON.parse(stored) as { name: string; token: string; refreshToken?: string | null; avatar?: string | null })
            : null,
        );
      } catch {
        setStudentRegistered(null);
      }
    };
    window.addEventListener("public-auth-updated", onPublicAuthUpdated);
    return () => window.removeEventListener("public-auth-updated", onPublicAuthUpdated);
  }, []);

  const scrollToSection = useCallback(
    (targetId: string) => {
      const scroll = () => {
        const el = document.getElementById(targetId);
        if (!el) return false;
        el.scrollIntoView({
          behavior: prefersReducedMotion() ? "auto" : "smooth",
          block: "start",
        });
        return true;
      };

      if (scroll()) return;

      let tries = 0;
      const timer = window.setInterval(() => {
        tries += 1;
        if (scroll() || tries >= 5) {
          window.clearInterval(timer);
        }
      }, 120);
    },
    [],
  );

  const handleLoginSuccess = useCallback(
    (data: { name: string; avatar?: string | null; token?: string | null; refreshToken?: string | null }) => {
      const token = data.token || "";
      const state = { name: data.name, token, refreshToken: data.refreshToken ?? null, avatar: data.avatar ?? null };
      try {
        localStorage.setItem("public-register-state", JSON.stringify(state));
      } catch {
        // ignore storage errors
      }
      setLoginOpen(false);
      setStudentRegistered(state);
      queryClient.invalidateQueries({ queryKey: STUDENT_PROFILE_QUERY_KEY });
      router.replace("/student/dashboard");
    },
    [queryClient, router],
  );

  const handleRegisterSuccess = useCallback(
    (response: PublicRegisterResponse) => {
      setAuthTokens(response.access_token, response.refresh_token);
      setTenantContext({
        // Registration returns feature flags at the top level. Merge them so
        // checkout uses the same tenant contract as login.
        tenant: {
          ...response.tenant,
          feature_flags: response.feature_flags ?? null,
        } as any,
        membership: response.membership as any,
        roles: response.roles as any,
        permissions: response.permissions as any,
        abilities: response.abilities as any,
        navigation: response.navigation as any,
      });
      setAuthUser(response.user as any);

      const state = { name: response.user.name, token: response.access_token, refreshToken: response.refresh_token, avatar: response.user.avatar ?? null };
      try {
        localStorage.setItem("public-register-state", JSON.stringify(state));
      } catch {
        // Keep the authenticated session and dashboard redirect even if storage is unavailable.
      }

      setRegisterOpen(false);
      setStudentRegistered(state);
      queryClient.invalidateQueries({ queryKey: STUDENT_PROFILE_QUERY_KEY });
      router.replace("/student/dashboard");
    },
    [setAuthTokens, setAuthUser, setTenantContext, queryClient, router],
  );

  useEffect(() => {
    const handleProfileUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ avatar?: string | null; name?: string }>).detail;
      if (!detail) return;

      // Keep the auth-store user fresh so the navbar shows the latest name/avatar
      const current = useAuthStore.getState().user;
      if (current) {
        setAuthUser({
          ...current,
          name: detail.name ?? current.name,
          avatar: detail.avatar ?? current.avatar,
        });
      }

      // Keep the navbar's mirrored session state + localStorage in sync
      setStudentRegistered((prev) => {
        if (!prev) return prev;
        const next = {
          ...prev,
          name: detail.name ?? prev.name,
          avatar: detail.avatar ?? prev.avatar,
        };
        try {
          localStorage.setItem("public-register-state", JSON.stringify(next));
        } catch {
          // ignore storage errors
        }
        return next;
      });
    };

    window.addEventListener("student-profile-updated", handleProfileUpdated);
    return () => window.removeEventListener("student-profile-updated", handleProfileUpdated);
  }, [setAuthUser]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setProfileDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // The public navbar reflects the *platform* branding (the Branding page),
  // not the teacher dashboard appearance. Falls back to the tenant's legacy
  // appearance branding so the navbar never breaks when platform branding is
  // partially configured.
  const platformBranding = usePlatformBranding();
  const brandLogo = platformBranding?.logo ?? tenant?.branding?.logo ?? null;
  const tenantName = platformBranding?.name ?? tenant?.name ?? "أكاديميتي";

  const navbarLogo = useMemo(
    () =>
      resolveNavbarLogo({
        logoType: platformBranding?.logoType ?? tenant?.branding?.logo_type ?? null,
        logoIcon: platformBranding?.logoIcon ?? tenant?.branding?.logo_icon ?? null,
        logoImage: platformBranding?.logoImage ?? tenant?.branding?.logo_image ?? null,
        alternateImage: tenant?.branding?.logo_image ?? null,
        legacyLogo: brandLogo,
        darkLogo: platformBranding?.darkLogo ?? tenant?.branding?.dark_logo ?? null,
        lightLogo: platformBranding?.lightLogo ?? tenant?.branding?.light_logo ?? null,
        theme,
      }),
    [platformBranding, tenant, brandLogo, theme],
  );

  return (
    <>
      <header className="sticky top-0 z-50 w-full" role="banner">
        <div
          className="nav-touch-solid relative flex h-14 w-full items-center justify-between gap-1.5 bg-background/75 px-2.5 backdrop-blur-2xl sm:gap-2 sm:px-4 lg:h-16 lg:gap-2 lg:px-8"
          style={{
            boxShadow: `0 8px 32px rgba(0,0,0,0.06)`,
          }}
        >
            {/* ── Logo ── */}
            <div className="relative z-10 flex items-center">
               <Link href="/" aria-label={tenantName} className="group relative flex items-center gap-2.5">
                <NavbarLogo plan={navbarLogo} />
                <span className="hidden text-base font-bold tracking-tight lg:inline lg:text-lg" style={{ color: primary }}>
                  {tenantName}
                </span>
              </Link>
            </div>

            {/* ── Desktop Nav ── */}
            <nav
              className="hidden lg:flex items-center gap-1 relative z-10"
              role="navigation"
              aria-label="القائمة الرئيسية"
            >
              {visibleNavLinks.map((link) => (
                <NavLinkItem
                  key={link.href}
                  href={link.href}
                  label={link.label}
                  icon={link.icon}
                  isActive={activeSection === link.href || pathname === link.href}
                  onClick={(e) => {
                    if (link.scrollTarget) {
                      if (pathname === "/") {
                        e.preventDefault();
                        scrollToSection(link.scrollTarget);
                      }
                    }
                    setActiveSection(link.href);
                  }}
                />
              ))}
            </nav>

            {/* ── Right actions ── */}
            <div className="relative z-10 flex items-center gap-1 sm:gap-1.5 lg:gap-2">
              {/* Search + theme stay in the top bar on every screen size. */}
              <div className="flex items-center gap-1 sm:gap-1.5 lg:gap-2">
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  title="بحث عن كورس (Ctrl+K)"
                  aria-label="بحث عن كورس"
                  className="relative flex h-8 w-8 items-center justify-center rounded-xl transition-transform duration-300 hover:scale-110 active:scale-90 group sm:h-9 sm:w-9 lg:h-10 lg:w-10"
                >
                  <span
                    className="absolute inset-0 rounded-xl"
                    style={{ boxShadow: `inset 0 0 0 1px hsl(var(--border))` }}
                  />
                  <span
                    className="absolute inset-0 rounded-xl opacity-0 group-hover:opacity-100 transition-all duration-300"
                    style={{
                      backgroundColor: secondary,
                      border: `3px solid var(--brand-primary)`,
                      boxShadow: `0 0 24px rgba(0,0,0,0.251)`,
                    }}
                  />
                  <Search className="h-4 w-4 relative z-10 group-hover:text-[var(--brand-secondary-contrast)] transition-colors duration-300 lg:h-[18px] lg:w-[18px]" />
                </button>

                <LocaleSwitcher
                  compact
                  buttonClassName="h-8 w-8 rounded-xl border-border/60 bg-background/40 text-muted-foreground hover:bg-accent sm:h-9 sm:w-9 lg:h-10 lg:w-10"
                />

                <ThemeBtn />
              </div>

              {/* Desktop auth */}
              <div className="flex items-center gap-1 sm:gap-2">
                {isLoggedIn ? (
                  <div className="relative" ref={dropdownRef}>
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      {walletEnabled && <WalletBalanceBadge onClick={() => setRechargeWalletOpen(true)} />}
                      <AppNotificationBellLive enabled={isLoggedIn} viewAllHref="/student/notifications" sessionOnly />
                      <button
                        type="button"
                        onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                        aria-expanded={profileDropdownOpen}
                        aria-haspopup="menu"
                        className="flex items-center gap-2.5 rounded-2xl px-2 py-1.5 transition-all duration-300 hover:scale-[1.02] active:scale-[0.98] group"
                        style={{
                          border: `1px solid ${profileDropdownOpen ? primary : "hsl(var(--border))"}`,
                          backgroundColor: profileDropdownOpen
                            ? "hsl(var(--accent) / 0.6)"
                            : "hsl(var(--background) / 0.5)",
                          boxShadow: profileDropdownOpen ? `0 4px 20px rgba(0,0,0,0.1)` : undefined,
                        }}
                      >
                        <div
                          className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold overflow-hidden shrink-0"
                          style={{
                            backgroundColor: primary,
                            color: `var(--brand-primary-contrast)`,
                            border: `2px solid ${secondary}`,
                            boxShadow: `0 2px 10px rgba(0,0,0,0.18)`,
                          }}
                        >
                          {sessionAvatar ? (
                            <img
                              src={sessionAvatar}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            sessionName?.charAt(0) ?? <User className="h-4 w-4" />
                          )}
                        </div>
                        <span className="text-sm font-semibold text-foreground/80 max-w-[100px] truncate hidden sm:block">
                          {sessionName}
                        </span>
                        <div className={`transition-transform duration-200 ${profileDropdownOpen ? "rotate-180" : ""}`}>
                          <ChevronDown className="h-4 w-4 text-muted-foreground/70 hidden sm:block" />
                        </div>
                      </button>
                    </div>

                    <div
                      aria-hidden={!profileDropdownOpen}
                      role="menu"
                      className={`glass-touch-solid absolute top-full end-0 z-50 mt-2 w-64 origin-top rounded-2xl border bg-background/95 backdrop-blur-2xl shadow-2xl overflow-hidden transition-all duration-200 ease-out ${
                        profileDropdownOpen ? "visible translate-y-0 scale-100 opacity-100" : "invisible pointer-events-none translate-y-2 scale-95 opacity-0"
                      }`}
                      style={{
                        borderColor: "hsl(var(--border))",
                        boxShadow: `0 20px 50px rgba(0,0,0,0.15), 0 0 0 1px rgba(0,0,0,0.06)`,
                      }}
                    >
                          {/* Header */}
                          <div
                            className="px-4 py-3 border-b"
                            style={{ borderColor: "hsl(var(--border))" }}
                          >
                            <div className="flex items-center gap-3">
                              <div
                                className="flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold overflow-hidden shrink-0"
                                style={{
                                  backgroundColor: primary,
                                  color: `var(--brand-primary-contrast)`,
                                  border: `2px solid ${secondary}`,
                                  boxShadow: `0 2px 12px rgba(0,0,0,0.25)`,
                                }}
                              >
                                {sessionAvatar ? (
                                  <img
                                    src={sessionAvatar}
                                    alt=""
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  sessionName?.charAt(0) ?? <User className="h-5 w-5" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-foreground truncate">
                                  {sessionName}
                                </p>
                                <p className="text-xs text-muted-foreground/60">
                                  حساب الطالب
                                </p>
                              </div>
                            </div>
                          </div>

                          {/* Menu items */}
                          <div className="p-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setProfileDropdownOpen(false);
                                router.push("/student/dashboard");
                              }}
                              className="group relative flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-sm font-medium text-foreground/80 hover:text-foreground transition-colors"
                            >
                              <span
                                className="absolute inset-0 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                                style={{ backgroundColor: "hsl(var(--accent) / 0.6)" }}
                              />
                              <span
                                className="absolute inset-y-1.5 start-1 w-1 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                                style={{ backgroundColor: primary }}
                              />
                              <LayoutDashboard className="h-4 w-4 relative z-10 text-muted-foreground/70 group-hover:text-[var(--brand-primary)] transition-colors" />
                              <span className="relative z-10">لوحة تحكم الطالب</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setProfileDropdownOpen(false);
                                setProfileDrawerOpen(true);
                              }}
                              className="group relative flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-sm text-foreground/80 hover:text-foreground transition-colors"
                            >
                              <span
                                className="absolute inset-0 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                                style={{ backgroundColor: "hsl(var(--accent) / 0.6)" }}
                              />
                              <span
                                className="absolute inset-y-1.5 start-1 w-1 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                                style={{ backgroundColor: primary }}
                              />
                              <User className="h-4 w-4 relative z-10 text-muted-foreground/70 group-hover:text-[var(--brand-primary)] transition-colors" />
                              <span className="relative z-10">المعلومات الشخصية</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setProfileDropdownOpen(false);
                                router.push(routes.studentSettings);
                              }}
                              className="group relative flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-sm text-foreground/80 hover:text-foreground transition-colors"
                            >
                              <span
                                className="absolute inset-0 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                                style={{ backgroundColor: "hsl(var(--accent) / 0.6)" }}
                              />
                              <span
                                className="absolute inset-y-1.5 start-1 w-1 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                                style={{ backgroundColor: primary }}
                              />
                              <Settings className="h-4 w-4 relative z-10 text-muted-foreground/70 group-hover:text-[var(--brand-primary)] transition-colors" />
                              <span className="relative z-10">الإعدادات</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setProfileDropdownOpen(false);
                                setChangePasswordOpen(true);
                              }}
                              className="group relative flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-sm text-foreground/80 hover:text-foreground transition-colors"
                            >
                              <span
                                className="absolute inset-0 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                                style={{ backgroundColor: "hsl(var(--accent) / 0.6)" }}
                              />
                              <span
                                className="absolute inset-y-1.5 start-1 w-1 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                                style={{ backgroundColor: primary }}
                              />
                              <KeyRound className="h-4 w-4 relative z-10 text-muted-foreground/70 group-hover:text-[var(--brand-primary)] transition-colors" />
                              <span className="relative z-10">تغيير كلمة المرور</span>
                            </button>

                            {walletEnabled && <button
                              type="button"
                              onClick={() => {
                                setProfileDropdownOpen(false);
                                setRechargeWalletOpen(true);
                              }}
                              className="group relative flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-sm text-foreground/80 hover:text-foreground transition-colors"
                            >
                              <span
                                className="absolute inset-0 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                                style={{ backgroundColor: "hsl(var(--accent) / 0.6)" }}
                              />
                              <span
                                className="absolute inset-y-1.5 start-1 w-1 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                                style={{ backgroundColor: primary }}
                              />
                              <Wallet className="h-4 w-4 relative z-10 text-muted-foreground/70 group-hover:text-[var(--brand-primary)] transition-colors" />
                              <span className="relative z-10">شحن المحفظة بالكود</span>
                            </button>}

                            {walletEnabled && <button
                              type="button"
                              onClick={() => {
                                setProfileDropdownOpen(false);
                                setOnlineRechargeOpen(true);
                              }}
                              className="group relative flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-sm text-foreground/80 hover:text-foreground transition-colors"
                            >
                              <span
                                className="absolute inset-0 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                                style={{ backgroundColor: "hsl(var(--accent) / 0.6)" }}
                              />
                              <span
                                className="absolute inset-y-1.5 start-1 w-1 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                                style={{ backgroundColor: primary }}
                              />
                              <CreditCard className="h-4 w-4 relative z-10 text-muted-foreground/70 group-hover:text-[var(--brand-primary)] transition-colors" />
                              <span className="relative z-10">شحن المحفظة أونلاين</span>
                            </button>}

                            {walletEnabled && <div className="my-1.5 mx-1 border-t" style={{ borderColor: "hsl(var(--border))" }} />}

                            <button
                              type="button"
                              onClick={handleLogout}
                              className="group relative flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-sm text-red-500 hover:text-red-600 transition-colors"
                            >
                              <span
                                className="absolute inset-0 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                                style={{ backgroundColor: "rgba(239, 68, 68, 0.08)" }}
                              />
                              <LogOut className="h-4 w-4 relative z-10 group-hover:-translate-x-0.5 transition-transform" />
                              <span className="relative z-10 font-medium">تسجيل الخروج</span>
                            </button>
                          </div>
                        </div>
                  </div>
                ) : (
                  <>
                    <div className="shrink-0 transition-transform duration-300 hover:scale-105 active:scale-95">
                      <button
                        type="button"
                        onClick={() => setLoginOpen(true)}
                        className="group relative inline-flex shrink-0 items-center gap-1 overflow-hidden whitespace-nowrap rounded-xl px-2 py-1.5 text-[10px] leading-none font-semibold transition-all duration-300 sm:gap-1.5 sm:px-3 sm:text-xs lg:gap-2 lg:rounded-2xl lg:px-3.5 lg:py-1.5 lg:text-sm"
                        style={{
                          color: "hsl(var(--foreground))",
                          border: `1px solid hsl(var(--border))`,
                          backgroundColor: "hsl(var(--background) / 0.5)",
                        }}
                      >
                        <span
                          className="absolute -inset-[2px] rounded-xl opacity-0 group-hover:opacity-100 transition-all duration-300 sm:rounded-2xl lg:rounded-2xl"
                          style={{
                            backgroundColor: secondary,
                            border: `3px solid var(--brand-primary)`,
                            boxShadow: `0 0 24px rgba(0,0,0,0.271)`,
                          }}
                        />
                        <span className="absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-700 bg-gradient-to-r from-transparent via-white/15 to-transparent" />
                        <LogIn className="h-3.5 w-3.5 relative z-10 group-hover:text-[var(--brand-secondary-contrast)] transition-colors sm:h-4 sm:w-4" />
                        <span className="relative z-10 whitespace-nowrap group-hover:text-[var(--brand-secondary-contrast)] transition-colors">تسجيل الدخول</span>
                      </button>
                    </div>

                    <div className="shrink-0 transition-transform duration-300 hover:scale-105 hover:-translate-y-px active:scale-95">
                      <button
                        type="button"
                        onClick={() => setRegisterOpen(true)}
                        className="group relative inline-flex shrink-0 items-center gap-1 overflow-hidden whitespace-nowrap rounded-xl px-2 py-1.5 text-[10px] leading-none font-semibold text-[var(--brand-primary-contrast)] transition-all duration-300 sm:gap-1.5 sm:px-3 sm:text-xs lg:gap-2 lg:rounded-2xl lg:px-3.5 lg:py-1.5 lg:text-sm"
                        style={{
                          backgroundColor: primary,
                          boxShadow: `0 4px 20px rgba(0,0,0,0.271)`,
                        }}
                      >
                        <span
                          className="absolute -inset-[3px] rounded-xl opacity-0 group-hover:opacity-100 transition-opacity duration-300 sm:rounded-2xl lg:rounded-[18px]"
                          style={{ border: `3px solid var(--brand-secondary)`, boxShadow: `0 0 28px rgba(0,0,0,0.333)` }}
                        />
                        <span className="absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-700 bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                        <Sparkles className="h-3.5 w-3.5 relative z-10 sm:h-4 sm:w-4" />
                        <span className="relative z-10 whitespace-nowrap">إنشاء حساب</span>
                        <ChevronLeft className="h-3 w-3 sm:h-3.5 sm:w-3.5 relative z-10 group-hover:-translate-x-1 transition-transform max-sm:hidden" />
                      </button>
                    </div>
                  </>
                )}
              </div>

            </div>
          </div>
      </header>

      <PublicRegisterCard
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        onSuccess={handleRegisterSuccess}
      />

      <PublicLoginCard
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onSuccess={handleLoginSuccess}
      />

      {registerSuccess && (
        <RegisterSuccessOverlay
          name={registeredName}
          onDone={() => setRegisterSuccess(false)}
        />
      )}

      <StudentProfileDrawer
        open={profileDrawerOpen}
        onClose={() => setProfileDrawerOpen(false)}
      />

      <ChangePasswordModal
        open={changePasswordOpen}
        onClose={() => setChangePasswordOpen(false)}
      />

      <RechargeWalletModal
        open={walletEnabled && rechargeWalletOpen}
        onClose={() => setRechargeWalletOpen(false)}
      />

      <OnlineRechargeModal
        open={walletEnabled && onlineRechargeOpen}
        onClose={() => setOnlineRechargeOpen(false)}
      />

      <CourseSearchDialog open={searchOpen} onOpenChange={setSearchOpen} />
    </>
  );
}
