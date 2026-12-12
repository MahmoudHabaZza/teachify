"use client";

import { useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Eye, EyeOff, Loader2, Lock, LogIn, CheckCircle, Mail, Phone } from "lucide-react";
import { authService } from "@/services/api/auth.service";
import { tenantService } from "@/services/api/tenant.service";
import { useAuthStore } from "@/stores/auth.store";
import { useTenantStore } from "@/stores/tenant.store";
import type { CurrentUserResponse, LoginResponse } from "@/types/auth.types";
import { publicRegisterService, type GoogleAuthResponse } from "../services/public-register.service";
import { GoogleAuthButton } from "./GoogleAuthButton";
import { cn } from "@/lib/cn";

interface PublicLoginCardProps {
  open: boolean;
  onClose: () => void;
  notice?: string;
  onSuccess: (response: {
    name: string;
    avatar?: string | null;
    token?: string | null;
    refreshToken?: string | null;
  }) => void;
}

interface FormErrors { [key: string]: string }

const ERROR_MESSAGES: Record<number, string> = {
  0: "تعذر الاتصال بالخادم. تحقق من اتصالك بالإنترنت",
  401: "بيانات الدخول غير صحيحة",
  402: "انتهت صلاحية الاشتراك",
  403: "هذا الحساب غير نشط",
  422: "بيانات الدخول غير صحيحة",
  429: "محاولات كثيرة جدًا. حاول مرة أخرى لاحقًا",
};

function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function isPhone(value: string) {
  return /^[\d+\s()-]{7,20}$/.test(value.trim());
}

export function PublicLoginCard({ open, onClose, notice, onSuccess }: PublicLoginCardProps) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [done, setDone] = useState(false);

  const [googleCompletion, setGoogleCompletion] = useState<{ token: string; profile: { name: string; email: string; avatar?: string | null } } | null>(null);
  const [googlePhone, setGooglePhone] = useState("");
  const [googleEmailNotifications, setGoogleEmailNotifications] = useState(true);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);

  const setAuthTokens = useAuthStore((s) => s.setTokens);
  const setAuthUser = useAuthStore((s) => s.setUser);
  const setTenantContext = useTenantStore((s) => s.setTenantContext);
  const googleClientId = useTenantStore((s) => s.googleClientId);
  const googleEnabled = Boolean(googleClientId?.trim());

  const resetForm = useCallback(() => {
    setIdentifier("");
    setPassword("");
    setErrors({});
    setTouched({});
    setApiError(null);
    setShowPassword(false);
    setDone(false);
    setGoogleCompletion(null);
    setGooglePhone("");
    setGoogleEmailNotifications(true);
    setGoogleBusy(false);
    setGoogleError(null);
  }, []);

  const handleClose = useCallback(() => { resetForm(); onClose(); }, [resetForm, onClose]);

  const validateField = useCallback((name: string, value: string) => {
    if (name === "identifier") {
      const v = value.trim();
      if (!v) return "أدخل البريد الإلكتروني أو رقم الهاتف";
      if (v.includes("@")) {
        if (!isEmail(v)) return "البريد الإلكتروني غير صحيح";
      } else if (!isPhone(v)) {
        return "أدخل بريدًا إلكترونيًا صحيحًا أو رقم هاتف صحيح";
      }
    }
    if (name === "password" && !value) return "كلمة المرور مطلوبة";
    return "";
  }, []);

  const validateAndUpdate = useCallback((field: string, value: string) => {
    const error = validateField(field, value);
    setErrors((prev) => {
      const next = { ...prev };
      if (error) next[field] = error; else delete next[field];
      return next;
    });
  }, [validateField]);

  const handleChange = (field: string, value: string) => {
    if (field === "identifier") setIdentifier(value);
    if (field === "password") setPassword(value);
    setApiError(null);
    if (touched[field]) validateAndUpdate(field, value);
  };

  const handleBlur = (field: string) => {
    setTouched((p) => ({ ...p, [field]: true }));
    const value = field === "identifier" ? identifier : password;
    validateAndUpdate(field, value);
  };

  const completeLogin = useCallback(async (loginResult: LoginResponse, redirectImmediately = false) => {
    setAuthTokens(loginResult.access_token, loginResult.refresh_token);
    setAuthUser(loginResult.user);

    const loginData: CurrentUserResponse = {
      user: loginResult.user,
      tenant: loginResult.tenant,
      membership: loginResult.membership,
      roles: loginResult.roles,
      permissions: loginResult.permissions,
      abilities: loginResult.abilities,
      navigation: loginResult.navigation,
      subscription: loginResult.subscription,
      plan: loginResult.plan,
      feature_flags: loginResult.feature_flags,
    };
    const context = await tenantService.resolveFromLogin(loginData);
    setTenantContext({
      tenant: context.tenant, membership: context.membership, roles: context.roles,
      permissions: context.permissions, abilities: context.abilities, navigation: context.navigation,
    });

    try {
      localStorage.setItem("public-register-state", JSON.stringify({
        name: loginResult.user.name,
        token: loginResult.access_token,
        refreshToken: loginResult.refresh_token,
        avatar: loginResult.user.avatar ?? null,
      }));
      window.dispatchEvent(new Event("public-auth-updated"));
    } catch {
      // Authentication and navigation must still complete if browser storage is unavailable.
    }

    const response = {
      name: loginResult.user.name,
      avatar: loginResult.user.avatar ?? null,
      token: loginResult.access_token,
      refreshToken: loginResult.refresh_token,
    };
    if (redirectImmediately) {
      onSuccess(response);
      return;
    }

    setDone(true);
    setTimeout(() => onSuccess(response), 900);
  }, [onSuccess, setAuthTokens, setAuthUser, setTenantContext]);

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    const allErrors: FormErrors = {};
    const idErr = validateField("identifier", identifier);
    const passErr = validateField("password", password);
    if (idErr) allErrors.identifier = idErr;
    if (passErr) allErrors.password = passErr;
    setTouched({ identifier: true, password: true });
    setErrors(allErrors);
    if (Object.keys(allErrors).length > 0) return;

    setIsPending(true);
    setApiError(null);
    try {
      const id = identifier.trim();
      const payload: Record<string, unknown> = { password };
      if (id.includes("@")) payload.email = id.toLowerCase();
      else payload.phone = id;
      const loginResult = await authService.login(payload as any);
      await completeLogin(loginResult);
    } catch (err: unknown) {
      const apiErr = err as { status?: number; message?: string; fieldErrors?: Record<string, string[]>; requestId?: string };
      const status = apiErr?.status ?? 0;
      if (apiErr?.fieldErrors) {
        const flat: FormErrors = {};
        for (const [k, msgs] of Object.entries(apiErr.fieldErrors)) {
          const msg = Array.isArray(msgs) ? (msgs[0] ?? "") : String(msgs);
          if (k === "email" || k === "phone") flat.identifier = msg;
          else flat[k] = msg;
        }
        setErrors((p) => ({ ...p, ...flat }));
      }
      const message = apiErr?.message || ERROR_MESSAGES[status] || "حدث خطأ غير متوقع. حاول مرة أخرى.";
      setApiError(apiErr?.requestId ? `${message} (Request reference: ${apiErr.requestId})` : message);
    } finally {
      setIsPending(false);
    }
  }, [identifier, password, validateField, completeLogin]);

  const isFullAuthResponse = (data: GoogleAuthResponse) =>
    !!data.access_token && !!data.user && !!data.tenant && !!data.membership;

  const handleGoogleToken = useCallback(async (accessToken: string) => {
    setGoogleError(null);
    setGoogleBusy(true);
    try {
      const data = await publicRegisterService.googleAuthenticate({ access_token: accessToken });
      if (data.needs_phone && data.completion_token) {
        setGoogleCompletion({
          token: data.completion_token,
          profile: {
            name: data.profile?.name ?? "",
            email: data.profile?.email ?? "",
            avatar: data.profile?.avatar ?? null,
          },
        });
        setGooglePhone("");
        return;
      }
      if (isFullAuthResponse(data)) {
        await completeLogin(data as unknown as LoginResponse, true);
        return;
      }
      setGoogleError("تعذر إكمال تسجيل الدخول عبر Google.");
    } catch (err: unknown) {
      const apiErr = err as { message?: string; fieldErrors?: Record<string, string[]>; requestId?: string };
      const fieldMsg = apiErr?.fieldErrors?.phone?.[0] || apiErr?.fieldErrors?.google?.[0];
      const message = fieldMsg || apiErr?.message || "تعذر تسجيل الدخول عبر Google.";
      setGoogleError(apiErr?.requestId ? `${message} (Request reference: ${apiErr.requestId})` : message);
    } finally {
      setGoogleBusy(false);
    }
  }, [completeLogin]);

  const handleGoogleComplete = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!googleCompletion) return;
    const phone = googlePhone.trim();
    if (!phone) { setGoogleError("رقم الهاتف مطلوب."); return; }
    if (!isPhone(phone)) { setGoogleError("رقم الهاتف غير صحيح"); return; }
    setGoogleBusy(true);
    setGoogleError(null);
    try {
      const data = await publicRegisterService.googleComplete({
        completion_token: googleCompletion.token,
        phone,
        email_notifications_enabled: googleEmailNotifications,
      });
      await completeLogin(data as unknown as LoginResponse, true);
    } catch (err: unknown) {
      const apiErr = err as { message?: string; fieldErrors?: Record<string, string[]>; requestId?: string };
      const fieldMsg = apiErr?.fieldErrors?.phone?.[0] || apiErr?.fieldErrors?.completion_token?.[0];
      const message = fieldMsg || apiErr?.message || "تعذر إكمال التسجيل عبر Google.";
      setGoogleError(apiErr?.requestId ? `${message} (Request reference: ${apiErr.requestId})` : message);
    } finally {
      setGoogleBusy(false);
    }
  }, [googleCompletion, googlePhone, googleEmailNotifications, completeLogin]);

  const inputClasses = (field: string) => cn(
    "h-10 w-full rounded-xl border bg-background/80 px-3 text-[13px] transition-all duration-200 placeholder:text-muted-foreground/35 focus:outline-none focus:ring-2 focus:ring-offset-1",
    touched[field] && errors[field] ? "border-red-400 focus:ring-red-400/30" : "border-border/50 focus:ring-primary/20 focus:border-primary/50",
  );

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[90] bg-black/40 backdrop-blur-sm" onClick={handleClose} />
          <motion.div initial={{ opacity: 0, scale: 0.95, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: "spring", stiffness: 320, damping: 26 }}
            className="fixed z-[100] inset-x-0 inset-y-0 m-auto w-[calc(100vw-2rem)] max-w-md h-fit max-h-[90vh] rounded-3xl border border-border/40 bg-card shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="absolute inset-x-0 top-0 h-1 rounded-t-3xl" style={{ background: `var(--brand-primary)` }} />
            <div className="p-5 sm:p-6 flex flex-col min-h-0 flex-1 overflow-y-auto">
              {done ? (
                <motion.div initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center justify-center py-8">
                  <CheckCircle className="h-10 w-10 mb-4" style={{ color: "var(--brand-primary)" }} />
                  <h3 className="text-lg font-bold text-foreground">تم تسجيل الدخول بنجاح!</h3>
                </motion.div>
              ) : (
                <>
                  <div className="mb-5 text-center">
                    <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl" style={{ background: `var(--brand-primary)` }}>
                      <LogIn className="h-5 w-5 text-white" />
                    </div>
                    <h2 className="text-base font-bold text-foreground">تسجيل الدخول</h2>
                    <p className="mt-1 text-xs text-muted-foreground/60">سجّل الدخول بالبريد الإلكتروني أو رقم الهاتف</p>
                    {notice && <p className="mt-3 rounded-lg bg-muted/60 px-3 py-2 text-xs leading-5 text-muted-foreground">{notice}</p>}
                  </div>

                  {googleEnabled && (
                    <div className="space-y-2 mb-4">
                      <GoogleAuthButton
                        onToken={handleGoogleToken}
                        onError={setGoogleError}
                        disabled={googleBusy || isPending}
                        label="المتابعة عبر Google"
                        clientId={googleClientId}
                      />
                      {googleError && (
                        <p className="rounded-lg bg-red-50 px-3 py-2 text-center text-xs text-red-600 dark:bg-red-950/20 dark:text-red-400">
                          {googleError}
                        </p>
                      )}
                      <div className="relative flex items-center gap-3 py-1">
                        <div className="h-px flex-1 bg-border/50" />
                        <span className="text-[11px] text-muted-foreground/50">
                          أو سجّل الدخول بالبريد ورقم الهاتف
                        </span>
                        <div className="h-px flex-1 bg-border/50" />
                      </div>
                    </div>
                  )}

                  {googleCompletion ? (
                    <form onSubmit={handleGoogleComplete} className="space-y-4">
                      <div className="rounded-xl border border-border/40 bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                        <div className="font-medium text-foreground/80">{googleCompletion.profile.name || "حساب Google"}</div>
                        <div dir="ltr" className="text-left">{googleCompletion.profile.email}</div>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-foreground/80 flex items-center gap-1.5">
                          <Phone className="h-3.5 w-3.5 text-muted-foreground/50" />
                          رقم الهاتف <span className="text-destructive">*</span>
                        </label>
                        <input
                          type="tel"
                          dir="ltr"
                          value={googlePhone}
                          onChange={(e) => { setGooglePhone(e.target.value); setGoogleError(null); }}
                          placeholder="+20 1XXXXXXXXX"
                          disabled={googleBusy}
                          className={cn(inputClasses("phone"), "text-left")}
                        />
                      </div>
                      <label className="flex items-center gap-2 text-xs text-foreground/70 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={googleEmailNotifications}
                          onChange={(e) => setGoogleEmailNotifications(e.target.checked)}
                          className="h-4 w-4 rounded border-border"
                          disabled={googleBusy}
                        />
                        تفعيل البريد الإلكتروني لاستقبال الإشعارات
                      </label>
                      <div className="flex gap-3 pt-1">
                        <button type="submit" disabled={googleBusy} className="relative flex-1 flex items-center justify-center gap-2 h-10 rounded-xl text-sm font-semibold text-white disabled:opacity-60" style={{ background: `var(--brand-primary)` }}>
                          {googleBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
                          <span>{googleBusy ? "جارٍ الإكمال..." : "إكمال تسجيل الدخول"}</span>
                        </button>
                        <button type="button" onClick={() => { setGoogleCompletion(null); setGooglePhone(""); setGoogleError(null); }} disabled={googleBusy} className="h-10 px-5 rounded-xl text-sm font-medium border border-border/50 bg-background/80 text-muted-foreground hover:text-foreground">رجوع</button>
                      </div>
                    </form>
                  ) : (
                    <form onSubmit={handleSubmit} className="space-y-4">
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-foreground/80 flex items-center gap-1.5">
                          <Mail className="h-3.5 w-3.5 text-muted-foreground/50" />
                          البريد الإلكتروني او رقم الهاتف
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={identifier}
                          onChange={(e) => handleChange("identifier", e.target.value)}
                          onBlur={() => handleBlur("identifier")}
                          placeholder="name@gmail.com أو +20 1XXXXXXXXX"
                          disabled={isPending}
                          className={cn(inputClasses("identifier"), "text-left")}
                        />
                        {touched.identifier && errors.identifier && <p className="text-xs text-red-500">{errors.identifier}</p>}
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-foreground/80 flex items-center gap-1.5"><Lock className="h-3.5 w-3.5 text-muted-foreground/50" />كلمة المرور</label>
                        <div className="relative">
                          <input type={showPassword ? "text" : "password"} dir="ltr" value={password} onChange={(e) => handleChange("password", e.target.value)} onBlur={() => handleBlur("password")}
                            placeholder="********" disabled={isPending} className={cn(inputClasses("password"), "text-left pe-10")} />
                          <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground/40 hover:text-muted-foreground/70" tabIndex={-1}>
                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                        {touched.password && errors.password && <p className="text-xs text-red-500">{errors.password}</p>}
                      </div>

                      {apiError && <div className="rounded-xl border border-red-200 bg-red-50 dark:bg-red-950/20 px-4 py-3"><p className="text-sm text-red-600 dark:text-red-400 text-center">{apiError}</p></div>}

                      <div className="flex gap-3 pt-1">
                        <button type="submit" disabled={isPending} className="relative flex-1 flex items-center justify-center gap-2 h-10 rounded-xl text-sm font-semibold text-white disabled:opacity-60" style={{ background: `var(--brand-primary)` }}>
                          {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
                          <span>{isPending ? "جارٍ تسجيل الدخول..." : "تسجيل الدخول"}</span>
                        </button>
                        <button type="button" onClick={handleClose} disabled={isPending} className="h-10 px-5 rounded-xl text-sm font-medium border border-border/50 bg-background/80 text-muted-foreground hover:text-foreground">إلغاء</button>
                      </div>
                    </form>
                  )}
                </>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
