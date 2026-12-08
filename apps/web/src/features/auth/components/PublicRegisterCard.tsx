"use client";

import { useState, useCallback, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Eye, EyeOff, CheckCircle, Loader2, Mail, ShieldCheck, ChevronDown } from "lucide-react";
import { usePublicRegister, type PublicRegisterPayload, type PublicRegisterResponse } from "../hooks/use-public-register";
import { publicRegisterService, isVerificationRequired, type GoogleAuthResponse } from "../services/public-register.service";
import { useTenantStore } from "@/stores/tenant.store";
import {
  CITIES_BY_GOVERNORATE,
  GENDER_OPTIONS,
  GOVERNORATES,
  normalizeStudentFieldConfig,
  STUDY_TYPES,
} from "@/features/student-fields";
import { GoogleAuthButton } from "./GoogleAuthButton";
import { cn } from "@/lib/cn";

const secondary = "var(--brand-secondary)";

interface PublicRegisterCardProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (response: PublicRegisterResponse) => void;
}

interface FormErrors {
  [key: string]: string;
}

interface FormData {
  name: string;
  email: string;
  email_notifications_enabled: boolean;
  phone: string;
  parent_phone: string;
  password: string;
  password_confirmation: string;
  gender: string;
  nationality: string;
  study_type: string;
  governorate: string;
  city: string;
}

const REGISTRATION_FIELD_LABELS: Record<string, string> = {
  name: "اسم الطالب",
  email: "البريد الإلكتروني",
  phone: "رقم الهاتف",
  parent_phone: "رقم هاتف ولي الأمر",
  password: "كلمة المرور",
  password_confirmation: "تأكيد كلمة المرور",
  tenant: "الأكاديمية",
};

function normalizePhoneInput(value: string): string {
  return value
    .replace(/[٠-٩۰-۹]/g, (digit) => {
      const code = digit.charCodeAt(0);
      return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
    })
    .replace(/[\u00a0\u202f\u2007]/g, " ")
    .trim();
}

function withRequestReference(message: string, requestId?: string): string {
  return requestId ? `${message} (Request reference: ${requestId})` : message;
}

function isValidPhone(value: string): boolean {
  return /^\+?[0-9][0-9\s().-]{5,23}[0-9]$/.test(normalizePhoneInput(value));
}


function validateField(name: string, value: string, allData: FormData): string {
  switch (name) {
    case "name": {
      if (!value.trim()) return "اسم الطالب مطلوب";
      const parts = value.trim().split(/\s+/);
      if (parts.length < 2) return "اكتب الاسم الأول واسم العائلة على الأقل.";
      return "";
    }
    case "email":
      if (!value.trim()) return "البريد الإلكتروني مطلوب";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) return "البريد الإلكتروني غير صحيح";
      return "";
    case "phone":
      if (!value.trim()) return "رقم الهاتف مطلوب";
      if (!isValidPhone(value)) return "أدخل رقم هاتف صحيحًا مع مفتاح الدولة عند الحاجة.";
      return "";
    case "parent_phone":
      if (!value.trim()) return "";
      if (!isValidPhone(value)) return "أدخل رقم هاتف صحيحًا مع مفتاح الدولة عند الحاجة.";
      return "";
    case "password": {
      if (!value) return "كلمة المرور مطلوبة";
      if (value.length < 8) return "كلمة المرور يجب أن تكون 8 أحرف على الأقل";
      return "";
    }
    case "password_confirmation": {
      if (!value) return "تأكيد كلمة المرور مطلوب";
      if (value !== allData.password) return "كلمتا المرور غير متطابقتين";
      return "";
    }
    default:
      return "";
  }
}

export function PublicRegisterCard({ open, onClose, onSuccess }: PublicRegisterCardProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [googleCompletion, setGoogleCompletion] = useState<{ token: string; profile: { name: string; email: string; avatar?: string | null } } | null>(null);
  const [googlePhone, setGooglePhone] = useState("");
  const [googleEmailNotifications, setGoogleEmailNotifications] = useState(true);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [verificationEmail, setVerificationEmail] = useState<string | null>(null);
  const [verificationCode, setVerificationCode] = useState("");
  const [verificationError, setVerificationError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [resentMessage, setResentMessage] = useState<string | null>(null);

  const [form, setForm] = useState<FormData>({
    name: "",
    email: "",
    email_notifications_enabled: true,
    phone: "",
    parent_phone: "",
    password: "",
    password_confirmation: "",
    gender: "",
    nationality: "",
    study_type: "",
    governorate: "",
    city: "",
  });

  const registerMutation = usePublicRegister();
  const resetRegisterMutation = registerMutation.reset;
  const registerFailed = registerMutation.isError;
  const googleClientId = useTenantStore((s) => s.googleClientId);
  const googleEnabled = Boolean(googleClientId?.trim());
  const storedFields = useTenantStore((s) => s.studentFields);
  const studentFields = normalizeStudentFieldConfig(storedFields);

  const availableCities = useMemo(() => {
    if (!form.governorate) return [];
    return CITIES_BY_GOVERNORATE[form.governorate] ?? [];
  }, [form.governorate]);

  const validateAndUpdate = useCallback(
    (fieldName: string, value: string) => {
      const error = validateField(fieldName, value, { ...form, [fieldName]: value });
      setErrors((prev) => {
        const next = { ...prev };
        if (error) {
          next[fieldName] = error;
        } else {
          delete next[fieldName];
        }
        return next;
      });
    },
    [form],
  );

  const handleChange = useCallback(
    (fieldName: string, value: string) => {
      if (registerFailed) resetRegisterMutation();
      setForm((prev) => ({ ...prev, [fieldName]: value }));
      if (touched[fieldName]) {
        validateAndUpdate(fieldName, value);
      }
      if (fieldName === "governorate") {
        setForm((prev) => ({ ...prev, city: "" }));
      }
      if (fieldName === "password" && touched.password_confirmation) {
        validateAndUpdate("password_confirmation", form.password_confirmation);
      }
    },
    [touched, form, validateAndUpdate, registerFailed, resetRegisterMutation],
  );

  const handleBlur = useCallback(
    (fieldName: string) => {
      setTouched((prev) => ({ ...prev, [fieldName]: true }));
      const v = form[fieldName as keyof FormData];
      validateAndUpdate(fieldName, typeof v === "string" ? v : "");
    },
    [form, validateAndUpdate],
  );

  const registrationApiError = registerMutation.error as {
    message?: string;
    status?: number;
    fieldErrors?: Record<string, string[]>;
    requestId?: string;
  } | null;
  const registrationServerErrors = Object.entries(registrationApiError?.fieldErrors ?? {});

  const isFullAuthResponse = (data: GoogleAuthResponse): data is PublicRegisterResponse =>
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
        onSuccess(data);
        return;
      }
      setGoogleError("تعذر إكمال تسجيل الدخول عبر Google.");
    } catch (err: unknown) {
      const apiErr = err as { message?: string; fieldErrors?: Record<string, string[]>; requestId?: string };
      const fieldMsg = apiErr?.fieldErrors?.phone?.[0] || apiErr?.fieldErrors?.google?.[0];
      setGoogleError(withRequestReference(fieldMsg || apiErr?.message || "تعذر تسجيل الدخول عبر Google.", apiErr?.requestId));
    } finally {
      setGoogleBusy(false);
    }
  }, [onSuccess]);

  const handleGoogleComplete = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!googleCompletion) return;
    const phone = googlePhone.trim();
    if (!phone) {
      setGoogleError("رقم الهاتف مطلوب.");
      return;
    }
    if (!/^[\d+\s()-]{7,20}$/.test(phone)) {
      setGoogleError("رقم الهاتف غير صحيح");
      return;
    }
    setGoogleBusy(true);
    setGoogleError(null);
    try {
      const data = await publicRegisterService.googleComplete({
        completion_token: googleCompletion.token,
        phone,
        email_notifications_enabled: googleEmailNotifications,
      });
      onSuccess(data);
    } catch (err: unknown) {
      const apiErr = err as { message?: string; fieldErrors?: Record<string, string[]>; requestId?: string };
      const fieldMsg = apiErr?.fieldErrors?.phone?.[0] || apiErr?.fieldErrors?.completion_token?.[0];
      setGoogleError(withRequestReference(fieldMsg || apiErr?.message || "تعذر إكمال التسجيل عبر Google.", apiErr?.requestId));
    } finally {
      setGoogleBusy(false);
    }
  }, [googleCompletion, googlePhone, googleEmailNotifications, onSuccess]);

  const handleVerifyEmail = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verificationEmail) return;
    const code = verificationCode.trim();
    if (!code) {
      setVerificationError("يرجى إدخال رمز التفعيل.");
      return;
    }
    setVerifying(true);
    setVerificationError(null);
    setResentMessage(null);
    try {
      const data = await publicRegisterService.verifyEmail({ email: verificationEmail, code });
      onSuccess(data);
    } catch (err: unknown) {
      const apiErr = err as { message?: string; fieldErrors?: Record<string, string[]>; requestId?: string };
      const fieldMsg = apiErr?.fieldErrors?.code?.[0] || apiErr?.fieldErrors?.token?.[0] || apiErr?.fieldErrors?.email?.[0];
      setVerificationError(withRequestReference(fieldMsg || apiErr?.message || "تعذر تفعيل البريد الإلكتروني.", apiErr?.requestId));
    } finally {
      setVerifying(false);
    }
  }, [verificationEmail, verificationCode, onSuccess]);

  const handleResendVerification = useCallback(async () => {
    if (!verificationEmail || resending) return;
    setResending(true);
    setVerificationError(null);
    setResentMessage(null);
    try {
      const res = await publicRegisterService.resendVerification({ email: verificationEmail });
      setResentMessage(res.message || "تم إرسال رمز تفعيل جديد.");
    } catch (err: unknown) {
      const apiErr = err as { message?: string; fieldErrors?: Record<string, string[]>; requestId?: string };
      const fieldMsg = apiErr?.fieldErrors?.email?.[0];
      setVerificationError(withRequestReference(fieldMsg || apiErr?.message || "تعذر إعادة إرسال رمز التفعيل.", apiErr?.requestId));
    } finally {
      setResending(false);
    }
  }, [verificationEmail, resending]);

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      registerMutation.reset();

      const allTouched: Record<string, boolean> = {};
      const allErrors: FormErrors = {};
      for (const [key, value] of Object.entries(form)) {
        allTouched[key] = true;
        const error = validateField(key, typeof value === "string" ? value : "", form);
        if (error) allErrors[key] = error;
      }
      setTouched(allTouched);
      setErrors(allErrors);

      if (Object.keys(allErrors).length > 0) return;

      const payload: PublicRegisterPayload = {
        name: form.name.trim(),
        email: form.email.trim(),
        email_notifications_enabled: !!form.email_notifications_enabled,
        phone: normalizePhoneInput(form.phone),
        password: form.password,
        password_confirmation: form.password_confirmation,
      };
      if (studentFields.parent_phone && form.parent_phone.trim()) payload.parent_phone = normalizePhoneInput(form.parent_phone);
      if (studentFields.gender && form.gender) payload.gender = form.gender;
      if (studentFields.study_type && form.study_type) payload.study_type = form.study_type;
      if (studentFields.nationality && form.nationality.trim()) payload.nationality = form.nationality.trim();
      if (studentFields.governorate && form.governorate) payload.governorate = form.governorate;
      if (studentFields.city && form.city) payload.city = form.city;

      registerMutation.mutate(payload, {
        onSuccess: (data) => {
          if (isVerificationRequired(data)) {
            setVerificationEmail(data.email);
            setVerificationCode("");
            setVerificationError(null);
            setResentMessage(data.message || "تم إرسال رمز التفعيل إلى بريدك الإلكتروني.");
            return;
          }
          onSuccess(data as PublicRegisterResponse);
        },
        onError: (err: unknown) => {
          const apiErr = err as { fieldErrors?: Record<string, string[]>; message?: string };
          const serverErrors = apiErr?.fieldErrors;
          if (serverErrors) {
            const flat: FormErrors = {};
            for (const [key, msgs] of Object.entries(serverErrors)) {
              flat[key] = Array.isArray(msgs) ? (msgs[0] ?? "") : String(msgs);
            }
            setErrors(flat);
            setTouched(
              Object.keys(serverErrors).reduce((acc, k) => ({ ...acc, [k]: true }), {}),
            );
          }
        },
      });
    },
    [form, registerMutation, onSuccess, studentFields],
  );

  const resetForm = useCallback(() => {
    setForm({
      name: "",
      email: "",
      email_notifications_enabled: true,
      phone: "",
      parent_phone: "",
      password: "",
      password_confirmation: "",
      gender: "",
      nationality: "",
      study_type: "",
      governorate: "",
      city: "",
    });
    setErrors({});
    setTouched({});
    setShowPassword(false);
    setGoogleCompletion(null);
    setGooglePhone("");
    setGoogleEmailNotifications(true);
    setGoogleBusy(false);
    setGoogleError(null);
    setVerificationEmail(null);
    setVerificationCode("");
    setVerificationError(null);
    setVerifying(false);
    setResending(false);
    setResentMessage(null);
  }, []);

  const handleClose = useCallback(() => {
    resetForm();
    onClose();
  }, [resetForm, onClose]);

  const inputClasses = (field: string) =>
    cn(
      "h-9 w-full rounded-lg border bg-background/80 px-3 py-1.5 text-[13px] transition-all duration-200",
      "placeholder:text-muted-foreground/40",
      "focus:outline-none focus:ring-2 focus:ring-offset-1",
      touched[field] && errors[field]
        ? "border-red-400 focus:ring-red-400/30"
        : "border-border/50 focus:ring-primary/20 focus:border-primary/50",
    );

  const selectClasses = (field: string) =>
    cn(
      "h-9 w-full rounded-lg border bg-background/80 px-3 py-1.5 text-[13px] transition-all duration-200 appearance-none cursor-pointer",
      "focus:outline-none focus:ring-2 focus:ring-offset-1",
      touched[field] && errors[field]
        ? "border-red-400 focus:ring-red-400/30"
        : "border-border/50 focus:ring-primary/20 focus:border-primary/50",
    );

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[90] bg-black/40 backdrop-blur-sm"
            onClick={handleClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: "spring", stiffness: 320, damping: 26 }}
            className="fixed z-[100] inset-x-0 inset-y-0 m-auto w-[calc(100vw-2rem)] max-w-lg h-fit max-h-[90vh] rounded-3xl border border-border/40 bg-card shadow-2xl shadow-black/10 flex flex-col"
            style={{ boxShadow: `0 25px 60px -12px rgba(0,0,0,0.145), 0 0 0 1px rgba(0,0,0,0.063)` }}
          >
            <div className="p-5 sm:p-6 flex flex-col min-h-0 flex-1 overflow-y-auto">
                <div className="mb-4">
                  <h2 className="text-base font-bold text-foreground text-center">إنشاء حساب طالب جديد</h2>
                  <p className="mt-1 text-xs text-muted-foreground/60 text-center">
                    أكمل البيانات التالية للتسجيل في الأكاديمية
                  </p>
                </div>

                {!verificationEmail && googleEnabled && (
                  <div className="space-y-2 mb-4">
                    <GoogleAuthButton
                      onToken={handleGoogleToken}
                      onError={setGoogleError}
                      disabled={googleBusy || registerMutation.isPending}
                      label="التسجيل / الدخول عبر Google"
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
                        أو أكمل بيانات التسجيل يدويًا
                      </span>
                      <div className="h-px flex-1 bg-border/50" />
                    </div>
                  </div>
                )}

                {verificationEmail ? (
                  <form onSubmit={handleVerifyEmail} className="space-y-4">
                    <div className="rounded-2xl border border-primary/15 bg-primary/5 p-4 text-center">
                      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                        <Mail className="h-6 w-6" />
                      </div>
                      <h3 className="text-sm font-bold text-foreground">تحقق من بريدك الإلكتروني</h3>
                      <p className="mt-1 text-xs text-muted-foreground leading-6">
                        أرسلنا رسالة تفعيل إلى
                        <span dir="ltr" className="mx-1 font-medium text-foreground">{verificationEmail}</span>
                        تحتوي على رمز تفعيل ورابط مباشر.
                      </p>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-foreground/80">رمز التفعيل</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        dir="ltr"
                        value={verificationCode}
                        onChange={(e) => { setVerificationCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 6)); setVerificationError(null); }}
                        placeholder="أدخل الرمز المكون من 6 أرقام"
                        className={cn(inputClasses("code"), "text-center tracking-[0.35em] font-semibold text-base")}
                        disabled={verifying}
                      />
                    </div>

                    {verificationError && (
                      <p className="text-xs text-red-500 text-center">{verificationError}</p>
                    )}
                    {resentMessage && !verificationError && (
                      <p className="text-xs text-emerald-600 text-center">{resentMessage}</p>
                    )}

                    <button
                      type="submit"
                      disabled={verifying || verificationCode.trim().length < 4}
                      className="relative w-full flex items-center justify-center gap-2 h-10 rounded-lg text-sm font-semibold text-white transition-all duration-300 disabled:opacity-60"
                      style={{ background: `var(--brand-primary)`, boxShadow: `0 4px 16px rgba(0,0,0,0.251)` }}
                    >
                      {verifying ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                      <span>{verifying ? "جارٍ التفعيل..." : "تفعيل الحساب"}</span>
                    </button>

                    <div className="flex items-center justify-between gap-3 text-xs">
                      <button
                        type="button"
                        onClick={handleResendVerification}
                        disabled={resending || verifying}
                        className="text-primary hover:underline disabled:opacity-50"
                      >
                        {resending ? "جارٍ الإرسال..." : "إعادة إرسال الرمز"}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setVerificationEmail(null); setVerificationCode(""); setVerificationError(null); setResentMessage(null); }}
                        disabled={verifying}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        تعديل البيانات
                      </button>
                    </div>

                    <p className="text-[11px] text-muted-foreground/60 text-center leading-6">
                      يمكنك التفعيل بالضغط على الرابط الموجود في الرسالة، أو بإدخال الرمز هنا.
                    </p>
                  </form>
                ) : googleCompletion ? (
                  <form onSubmit={handleGoogleComplete} className="space-y-3">
                    <div className="rounded-xl border border-border/40 bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                      <div className="font-medium text-foreground/80">{googleCompletion.profile.name || "حساب Google"}</div>
                      <div dir="ltr" className="text-left">{googleCompletion.profile.email}</div>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-foreground/80">
                        رقم الهاتف <span className="text-destructive">*</span>
                      </label>
                      <input
                        type="tel"
                        dir="ltr"
                        value={googlePhone}
                        onChange={(e) => { setGooglePhone(e.target.value); setGoogleError(null); }}
                        placeholder="+20 1XXXXXXXXX"
                        className={cn(inputClasses("phone"), "text-left")}
                        disabled={googleBusy}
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
                      <button
                        type="submit"
                        disabled={googleBusy}
                        className="relative flex-1 flex items-center justify-center gap-2 h-10 rounded-lg text-sm font-semibold text-white transition-all duration-300 disabled:opacity-60"
                        style={{ background: `var(--brand-primary)`, boxShadow: `0 4px 16px rgba(0,0,0,0.251)` }}
                      >
                        {googleBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                        <span>{googleBusy ? "جارٍ الإكمال..." : "إكمال التسجيل"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => { setGoogleCompletion(null); setGooglePhone(""); setGoogleError(null); }}
                        disabled={googleBusy}
                        className="h-10 px-5 rounded-lg text-sm font-medium border border-border/50 bg-background/80 text-muted-foreground hover:text-foreground hover:bg-accent/50 transition-all duration-200"
                      >
                        رجوع
                      </button>
                    </div>
                  </form>
                ) : (
                <form onSubmit={handleSubmit} className="space-y-3" noValidate>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-foreground/80">
                      اسم الطالب <span className="text-destructive">*</span>
                    </label>
                    <input
                      type="text"
                      autoComplete="name"
                      autoCapitalize="words"
                      value={form.name}
                      onChange={(e) => handleChange("name", e.target.value)}
                      onBlur={() => handleBlur("name")}
                      placeholder="أحمد محمد عبدالله علي"
                      className={inputClasses("name")}
                    />
                    {touched.name && errors.name && (
                      <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="text-xs text-red-500">{errors.name}</motion.p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-foreground/80">
                      البريد الإلكتروني <span className="text-destructive">*</span>
                    </label>
                    <input
                      type="email"
                      dir="ltr"
                      autoComplete="email"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      value={form.email}
                      onChange={(e) => handleChange("email", e.target.value)}
                      onBlur={() => handleBlur("email")}
                      placeholder="name@gmail.com"
                      className={cn(inputClasses("email"), "text-left")}
                    />
                    {touched.email && errors.email && (
                      <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="text-xs text-red-500">{errors.email}</motion.p>
                    )}
                    <label className="mt-1 flex items-center gap-2 text-xs text-foreground/70 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.email_notifications_enabled}
                        onChange={(e) => setForm((prev) => ({ ...prev, email_notifications_enabled: e.target.checked }))}
                        className="h-4 w-4 rounded border-border"
                      />
                      تفعيل البريد الإلكتروني لاستقبال الإشعارات
                    </label>
                  </div>


                  {studentFields.study_type && (
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-foreground/80">نوع الدراسة</label>
                      <div className="relative">
                        <select
                          value={form.study_type}
                          onChange={(e) => handleChange("study_type", e.target.value)}
                          onBlur={() => handleBlur("study_type")}
                          className={selectClasses("study_type")}
                        >
                          <option value="">اختر النوع</option>
                          {STUDY_TYPES.map((type) => (
                            <option key={type} value={type}>{type}</option>
                          ))}
                        </select>
                        <ChevronDown className="absolute start-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/50 pointer-events-none" />
                      </div>
                    </div>
                  )}

                  <div className={cn("grid gap-3", studentFields.parent_phone ? "grid-cols-2" : "grid-cols-1")}>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-foreground/80">
                        رقم الهاتف <span className="text-destructive">*</span>
                      </label>
                      <input
                        type="tel"
                        dir="ltr"
                        inputMode="tel"
                        autoComplete="tel"
                        value={form.phone}
                        onChange={(e) => handleChange("phone", e.target.value)}
                        onBlur={() => handleBlur("phone")}
                        placeholder="+20 1XXXXXXXXX"
                        className={cn(inputClasses("phone"), "text-left")}
                      />
                      {touched.phone && errors.phone && (
                        <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="text-xs text-red-500">{errors.phone}</motion.p>
                      )}
                    </div>
                    {studentFields.parent_phone && (
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-foreground/80">رقم هاتف ولي الأمر</label>
                        <input
                          type="tel"
                          dir="ltr"
                          inputMode="tel"
                          autoComplete="tel-national"
                          value={form.parent_phone}
                          onChange={(e) => handleChange("parent_phone", e.target.value)}
                          onBlur={() => handleBlur("parent_phone")}
                          placeholder="+20 1XXXXXXXXX"
                          className={cn(inputClasses("parent_phone"), "text-left")}
                        />
                        {touched.parent_phone && errors.parent_phone && (
                          <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="text-xs text-red-500">{errors.parent_phone}</motion.p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-foreground/80">
                      كلمة المرور <span className="text-destructive">*</span>
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? "text" : "password"}
                        dir="ltr"
                        value={form.password}
                        onChange={(e) => handleChange("password", e.target.value)}
                        onBlur={() => handleBlur("password")}
                        placeholder="8 أحرف على الأقل"
                        className={cn(inputClasses("password"), "text-left pe-10")}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute end-3.5 top-1/2 -translate-y-1/2 text-muted-foreground/50 hover:text-foreground transition-colors"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    {touched.password && errors.password && (
                      <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="text-xs text-red-500">{errors.password}</motion.p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-foreground/80">
                      تأكيد كلمة المرور <span className="text-destructive">*</span>
                    </label>
                    <input
                      type={showPassword ? "text" : "password"}
                      dir="ltr"
                      value={form.password_confirmation}
                      onChange={(e) => handleChange("password_confirmation", e.target.value)}
                      onBlur={() => handleBlur("password_confirmation")}
                      placeholder="أعد إدخال كلمة المرور"
                      className={cn(inputClasses("password_confirmation"), "text-left")}
                    />
                    {touched.password_confirmation && errors.password_confirmation && (
                      <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="text-xs text-red-500">{errors.password_confirmation}</motion.p>
                    )}
                  </div>

                  {studentFields.gender && (
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-foreground/80">الجنس</label>
                      <div className="relative">
                        <select
                          value={form.gender}
                          onChange={(e) => handleChange("gender", e.target.value)}
                          onBlur={() => handleBlur("gender")}
                          className={selectClasses("gender")}
                        >
                          <option value="">اختر الجنس</option>
                          {GENDER_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>{option.label}</option>
                          ))}
                        </select>
                        <ChevronDown className="absolute start-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/50 pointer-events-none" />
                      </div>
                    </div>
                  )}

                  {studentFields.nationality && (
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-foreground/80">الجنسية</label>
                      <input
                        type="text"
                        value={form.nationality}
                        onChange={(e) => handleChange("nationality", e.target.value)}
                        onBlur={() => handleBlur("nationality")}
                        placeholder="مصرية / سعودية / ..."
                        className={inputClasses("nationality")}
                      />
                    </div>
                  )}

                  {(studentFields.governorate || studentFields.city) && (
                  <div className={cn("grid gap-3", studentFields.governorate && studentFields.city ? "grid-cols-2" : "grid-cols-1")}>
                    {studentFields.governorate && (
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-foreground/80">المحافظة</label>
                      <div className="relative">
                        <select
                          value={form.governorate}
                          onChange={(e) => handleChange("governorate", e.target.value)}
                          onBlur={() => handleBlur("governorate")}
                          className={selectClasses("governorate")}
                        >
                          <option value="">اختر المحافظة</option>
                          {GOVERNORATES.map((gov) => (
                            <option key={gov} value={gov}>{gov}</option>
                          ))}
                        </select>
                        <ChevronDown className="absolute start-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/50 pointer-events-none" />
                      </div>
                    </div>
                    )}
                    {studentFields.city && (
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-foreground/80">المدينة</label>
                      <div className="relative">
                        <select
                          value={form.city}
                          onChange={(e) => handleChange("city", e.target.value)}
                          onBlur={() => handleBlur("city")}
                          disabled={!form.governorate}
                          className={cn(selectClasses("city"), !form.governorate && "opacity-50 cursor-not-allowed")}
                        >
                          <option value="">اختر المدينة</option>
                          {availableCities.map((city) => (
                            <option key={city} value={city}>{city}</option>
                          ))}
                        </select>
                        <ChevronDown className="absolute start-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/50 pointer-events-none" />
                      </div>
                    </div>
                    )}
                  </div>
                  )}

                  {registerMutation.isError && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 dark:bg-red-950/20"
                      role="alert"
                      aria-live="polite"
                    >
                      <p className="text-sm font-medium text-red-700 dark:text-red-300">
                        {registrationApiError?.status === 0
                          ? "الاتصال بالخادم غير مستقر. يمكنك إعادة المحاولة بنفس البريد والرقم؛ لن يُنشأ الحساب مرتين."
                          : registrationServerErrors.length
                            ? "راجع البيانات التالية ثم حاول مرة أخرى:"
                            : registrationApiError?.message ?? "تعذر إنشاء الحساب الآن. حاول مرة أخرى بعد قليل."}
                      </p>
                      {registrationApiError?.requestId && (
                        <p className="mt-1 text-[11px] text-red-600/80 dark:text-red-400/80" dir="ltr">
                          Request reference: {registrationApiError.requestId}
                        </p>
                      )}
                      {registrationServerErrors.length > 0 && (
                        <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-red-600 dark:text-red-400">
                          {registrationServerErrors.flatMap(([field, messages]) => messages.map((message, index) => (
                            <li key={`${field}-${index}`}>
                              {REGISTRATION_FIELD_LABELS[field] ? `${REGISTRATION_FIELD_LABELS[field]}: ` : ""}{message}
                            </li>
                          )))}
                        </ul>
                      )}
                    </motion.div>
                  )}

                  <div className="flex gap-3 pt-1">
                    <button
                      type="submit"
                      disabled={registerMutation.isPending}
                      className="relative flex-1 flex items-center justify-center gap-2 h-10 rounded-lg text-sm font-semibold text-white transition-all duration-300 disabled:opacity-60"
                      style={{
                        background: `var(--brand-primary)`,
                        boxShadow: `0 4px 16px rgba(0,0,0,0.251)`,
                      }}
                    >
                      {registerMutation.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : null}
                      <span>{registerMutation.isPending ? "جارٍ التسجيل..." : "إنشاء الحساب"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleClose}
                      disabled={registerMutation.isPending}
                      className="h-10 px-5 rounded-lg text-sm font-medium border border-border/50 bg-background/80 text-muted-foreground hover:text-foreground hover:bg-accent/50 transition-all duration-200"
                    >
                      إلغاء
                    </button>
                  </div>
                </form>
                )}

                <div className="mt-3 pt-3 border-t border-border/30 text-center">
                  <p className="text-[11px] text-muted-foreground/40">
                    بالتسجيل، أنت توافق على شروط الاستخدام وسياسة الخصوصية
                  </p>
                </div>
              </div>
            </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

export function RegisterSuccessOverlay({ name, onDone }: { name: string; onDone: () => void }) {
  return (
    <AnimatePresence>
      <motion.div
        key="overlay-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[90] bg-black/40 backdrop-blur-sm"
        onClick={onDone}
      />
      <motion.div
        key="overlay-card"
        initial={{ opacity: 0, scale: 0.85, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.85, y: 20 }}
        transition={{ type: "spring", stiffness: 320, damping: 24 }}
        className="fixed z-[100] top-1/2 inset-x-0 mx-auto -translate-y-1/2 w-[calc(100vw-2rem)] max-w-sm rounded-3xl border border-border/40 bg-card p-8 text-center shadow-2xl"
        style={{ boxShadow: `0 25px 60px -12px rgba(0,0,0,0.188)` }}
      >
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 400, damping: 15, delay: 0.15 }}
          className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full"
        >
          <CheckCircle className="h-8 w-8" style={{ color: secondary }} />
        </motion.div>
        <h3 className="text-lg font-bold text-foreground">تم التسجيل بنجاح!</h3>
        <p className="mt-2 text-sm text-muted-foreground/60">
          مرحباً <span className="font-semibold text-foreground">{name}</span>
          <br />
          تم إنشاء حسابك بنجاح في الأكاديمية
        </p>
        <button
          onClick={onDone}
          className="mt-6 h-11 px-8 rounded-xl text-sm font-semibold text-white transition-all duration-300"
          style={{
            background: `var(--brand-primary)`,
            boxShadow: `0 4px 16px rgba(0,0,0,0.251)`,
          }}
        >
          الذهاب للرئيسية
        </button>
      </motion.div>
    </AnimatePresence>
  );
}
