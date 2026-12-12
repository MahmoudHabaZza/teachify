"use client";

import { useCallback, useState } from "react";
import { Check, Copy, CreditCard, ExternalLink, KeyRound, RefreshCw, Save, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import {
  AppPage, AppPageHeader, AppDivider, AppButton,
  AppCard, AppCardHeader, AppCardTitle, AppCardDescription, AppCardContent,
  AppInput, AppSelect, AppSelectValue, AppSelectTrigger, AppSelectContent,
  AppSelectItem, AppSwitch, AppLoadingState, AppErrorState,
} from "@/components/ui";
import { usePaymentGatewaySettings, useUpdatePaymentGateway } from "@/features/payments/hooks";
import { paymentGatewayService } from "@/features/payments/services";
import type { FawaterkPaymentMethod, GatewaySettings, PaymentProvider } from "@/features/payments/types";

interface GatewayCardProps {
  provider: PaymentProvider;
  settings: GatewaySettings;
}

function GatewayCard({ provider, settings }: GatewayCardProps) {
  const updateSettings = useUpdatePaymentGateway();
  const isFawaterk = provider === "fawaterk";
  const isPayPal = provider === "paypal";
  const isPaymob = provider === "paymob";
  const [environment, setEnvironment] = useState<"test" | "live" | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [fawaterkClientId, setFawaterkClientId] = useState("");
  const [fawaterkClientSecret, setFawaterkClientSecret] = useState("");
  const [vendorApiKey, setVendorApiKey] = useState("");
  const [integrationId, setIntegrationId] = useState(settings.integration_id ?? "");
  const [iframeId, setIframeId] = useState(settings.iframe_id ?? "");
  const [activeToggled, setActiveToggled] = useState<boolean | null>(null);
  const [fawaterkMethods, setFawaterkMethods] = useState<FawaterkPaymentMethod[] | null>(null);
  const [isCheckingFawaterk, setIsCheckingFawaterk] = useState(false);
  const activeEnvironment = environment ?? settings.environment ?? "test";
  const isActive = activeToggled ?? settings.is_active;
  const isLegacyFawaterk = isFawaterk && settings.api_version === "v2" && settings.has_api_key;

  const handleSave = useCallback(() => {
    updateSettings.mutate({
      provider,
      environment: activeEnvironment,
      is_active: isActive,
      ...(isPayPal
        ? {
            client_id: apiKey.trim() || null,
            client_secret: secretKey.trim() || null,
          }
        : isPaymob
          ? {
              api_key: apiKey.trim() || null,
              hmac_secret: secretKey.trim() || null,
              integration_id: integrationId.trim() ? Number(integrationId) : undefined,
              iframe_id: iframeId.trim() ? Number(iframeId) : undefined,
            }
        : isFawaterk
          ? isLegacyFawaterk
            ? {
                api_key: apiKey.trim() || null,
                client_id: fawaterkClientId.trim() || null,
                client_secret: fawaterkClientSecret.trim() || null,
              }
            : {
                client_id: apiKey.trim() || null,
                client_secret: secretKey.trim() || null,
                api_key: vendorApiKey.trim() || null,
              }
          : { api_key: apiKey.trim() || null }),
    }, {
      onSuccess: (result) => {
        if (isFawaterk && isActive && !result.data.fawaterk.is_active) {
          setActiveToggled(false);
          setFawaterkMethods([]);
        }
        setApiKey("");
        setSecretKey("");
        setVendorApiKey("");
        setFawaterkClientId("");
        setFawaterkClientSecret("");
      },
    });
  }, [activeEnvironment, apiKey, fawaterkClientId, fawaterkClientSecret, integrationId, iframeId, isActive, isFawaterk, isLegacyFawaterk, isPayPal, isPaymob, provider, secretKey, updateSettings, vendorApiKey]);

  const hasFirstCredential = isPayPal || (isFawaterk && !isLegacyFawaterk) ? settings.has_client_id : settings.has_api_key;
  const firstCredentialPlaceholder = isPayPal
    ? settings.client_id_masked || "Enter Client ID"
    : isFawaterk
      ? isLegacyFawaterk
        ? settings.api_key_masked || "Legacy API Key"
        : settings.client_id_masked || "OAuth Client ID from Fawaterak"
      : settings.api_key_masked || "Enter API Key";
  const showSecretCredential = !isFawaterk || !isLegacyFawaterk;
  const title = isPayPal ? "PayPal" : isPaymob ? "Paymob" : "فواتيرك";

  const checkFawaterkMethods = async () => {
    if (!settings.has_api_key) {
      toast.error("احفظ مفتاح API أولاً حتى نتحقق من طرق الدفع.");
      return;
    }

    setIsCheckingFawaterk(true);
    try {
      const methods = await paymentGatewayService.getFawaterkMethods();
      setFawaterkMethods(methods);
      toast.success(`تم الاتصال بفواتيرك. طرق الدفع المتاحة: ${methods.length}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر الاتصال بفواتيرك.");
    } finally {
      setIsCheckingFawaterk(false);
    }
  };

  return (
    <AppCard>
      <AppCardHeader>
        <div className="flex items-start justify-between gap-4">
          <div>
            <AppCardTitle>{title}</AppCardTitle>
            <AppCardDescription>
              {isPayPal
                ? "اربط حساب PayPal التجاري لاستقبال مدفوعات الطلاب مباشرةً."
                : isPaymob
                  ? "اربط حساب Paymob لقبول مدفوعات البطاقات، بما فيها البطاقات الدولية عند تفعيلها في حسابك."
                  : "اربط حساب فواتيرك لاستقبال مدفوعات الطلاب."}
            </AppCardDescription>
          </div>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10">
            <CreditCard className="h-5 w-5 text-primary" />
          </div>
        </div>
      </AppCardHeader>
      <AppCardContent className="space-y-5">
        <div className="flex items-center justify-between rounded-xl border border-border/60 p-4">
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-5 w-5 text-primary" />
            <div>
              <p className="text-sm font-medium">تفعيل {title}</p>
              <p className="text-xs text-muted-foreground">
                {isActive ? "متاحة للطلاب عند الدفع" : "غير مفعّلة حالياً"}
              </p>
            </div>
          </div>
          <AppSwitch checked={isActive} onCheckedChange={setActiveToggled} />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">بيئة الاتصال</label>
          <AppSelect value={activeEnvironment} onValueChange={(value) => setEnvironment(value as "test" | "live")}>
            <AppSelectTrigger>
              <AppSelectValue placeholder="اختر البيئة" />
            </AppSelectTrigger>
            <AppSelectContent>
              <AppSelectItem value="test">تجريبية (Sandbox / Test)</AppSelectItem>
              <AppSelectItem value="live">إنتاج (Live)</AppSelectItem>
            </AppSelectContent>
          </AppSelect>
        </div>

        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm font-medium">
            <KeyRound className="h-4 w-4 text-muted-foreground" />
            {isPayPal ? "Client ID" : isFawaterk && !isLegacyFawaterk ? "OAuth Client ID" : "API Key"}
          </label>
          <AppInput
            type="password"
            dir="ltr"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder={firstCredentialPlaceholder}
            autoComplete="new-password"
          />
          {hasFirstCredential && (
            <p className="text-xs text-muted-foreground">
              بيانات محفوظة. اترك الحقل فارغاً للاحتفاظ بها.
            </p>
          )}
        </div>

        {showSecretCredential && (
          <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm font-medium">
            <KeyRound className="h-4 w-4 text-muted-foreground" />
            {isPayPal ? "Client Secret" : isPaymob ? "HMAC Secret" : isFawaterk ? "OAuth Client Secret" : "المفتاح السري"}
          </label>
          <AppInput
            type="password"
            dir="ltr"
            value={secretKey}
            onChange={(event) => setSecretKey(event.target.value)}
            placeholder={
              isPayPal
                ? settings.has_client_secret ? "••••••••••••" : "أدخل Client Secret"
                : isFawaterk
                  ? settings.has_client_secret ? "••••••••••••" : "OAuth Client Secret"
                  : isPaymob
                  ? settings.has_hmac_secret ? "••••••••••••" : "أدخل HMAC Secret"
                  : settings.has_secret_key ? "••••••••••••" : "أدخل المفتاح السري"
            }
            autoComplete="new-password"
          />
          {(isPayPal ? settings.has_client_secret : isFawaterk ? settings.has_client_secret : isPaymob ? settings.has_hmac_secret : settings.has_secret_key) && (
            <p className="text-xs text-muted-foreground">
              المفتاح السري محفوظ بشكل مشفّر. اترك الحقل فارغاً للاحتفاظ به.
            </p>
          )}
        </div>
        )}

        {isFawaterk && isLegacyFawaterk && (
          <>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-medium">
                <KeyRound className="h-4 w-4 text-muted-foreground" /> OAuth Client ID
              </label>
              <AppInput
                type="password"
                dir="ltr"
                value={fawaterkClientId}
                onChange={(event) => setFawaterkClientId(event.target.value)}
                placeholder={settings.client_id_masked || "OAuth Client ID from Fawaterak"}
                autoComplete="new-password"
              />
              {settings.has_client_id && <p className="text-xs text-muted-foreground">بيانات محفوظة. اترك الحقل فارغًا للاحتفاظ بها.</p>}
            </div>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-medium">
                <KeyRound className="h-4 w-4 text-muted-foreground" /> OAuth Client Secret
              </label>
              <AppInput
                type="password"
                dir="ltr"
                value={fawaterkClientSecret}
                onChange={(event) => setFawaterkClientSecret(event.target.value)}
                placeholder={settings.has_client_secret ? "••••••••••••" : "OAuth Client Secret from Fawaterak"}
                autoComplete="new-password"
              />
              {settings.has_client_secret && <p className="text-xs text-muted-foreground">المفتاح السري محفوظ ومشفّر. اترك الحقل فارغًا للاحتفاظ به.</p>}
            </div>
          </>
        )}

        {isFawaterk && !isLegacyFawaterk && (
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm font-medium">
              <KeyRound className="h-4 w-4 text-muted-foreground" /> Vendor API Key (Webhook Signature)
            </label>
            <AppInput
              type="password"
              dir="ltr"
              value={vendorApiKey}
              onChange={(event) => setVendorApiKey(event.target.value)}
              placeholder={settings.api_key_masked || "Vendor API Key from Fawaterak"}
              autoComplete="new-password"
            />
            {settings.has_api_key && <p className="text-xs text-muted-foreground">مفتاح التاجر محفوظ ومشفّر، اترك الحقل فارغًا للاحتفاظ به.</p>}
          </div>
        )}

        {isFawaterk && (
          <div className="space-y-4 rounded-xl border border-border/60 bg-muted/20 p-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold">إعدادات متكاملة وطرق دفع متعددة</p>
              <p className="text-xs leading-6 text-muted-foreground">
                {isLegacyFawaterk
                  ? "هذا الحساب يستخدم تكامل فواتيرك API v2 القديم. للحسابات الجديدة يُفضّل استخدام OAuth Client ID وClient Secret مع Vendor API Key للتحقق من توقيع الإشعارات."
                  : "يستخدم تكامل فواتيرك API v3 بيانات OAuth (Client ID وClient Secret)، مع Vendor API Key للتحقق من توقيع إشعارات الدفع. تُستخدم بيانات الربط على الخادم فقط، وتظهر للطلاب طرق الدفع المفعّلة في حسابك."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isCheckingFawaterk || !settings.has_api_key}
                onClick={checkFawaterkMethods}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-background px-3 text-xs font-semibold transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isCheckingFawaterk ? "animate-spin" : ""}`} />
                {isCheckingFawaterk ? "جارٍ التحقق..." : "اختبار الاتصال وجلب الطرق"}
              </button>
              <a
                href="https://app.fawaterk.com/"
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-semibold text-primary hover:bg-primary/5"
              >
                لوحة فواتيرك <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>

            {fawaterkMethods && (
              <div className="space-y-2" aria-live="polite">
                <p className="text-xs font-semibold text-muted-foreground">
                  الطرق المفعّلة في حسابك ({fawaterkMethods.length})
                </p>
                {fawaterkMethods.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {fawaterkMethods.map((method) => (
                      <span
                        key={method.payment_id}
                        className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background px-3 py-1.5 text-xs font-medium"
                      >
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        {method.name_ar || method.name_en}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-lg bg-amber-500/10 p-3 text-xs leading-5 text-amber-800 dark:text-amber-200">
                    لم يفعّل حساب فواتيرك أي طريقة دفع بعد. اطلب تفعيل الخيارات التي تحتاجها ثم أعد المحاولة.
                  </p>
                )}
              </div>
            )}

            {settings.webhook_url && (
              <div className="space-y-2 border-t border-border/60 pt-3">
                <p className="text-xs font-semibold">رابط إشعارات الدفع (Webhook)</p>
                <div className="flex flex-wrap items-center gap-2">
                  <code dir="ltr" className="min-w-0 flex-1 break-all rounded-lg bg-background px-3 py-2 text-[11px] text-muted-foreground">
                    {settings.webhook_url}
                  </code>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(settings.webhook_url!);
                        toast.success("تم نسخ رابط Webhook.");
                      } catch {
                        toast.error("تعذر النسخ تلقائياً؛ انسخ الرابط يدوياً.");
                      }
                    }}
                    className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-background px-3 text-xs font-semibold"
                  >
                    <Copy className="h-3.5 w-3.5" /> نسخ الرابط
                  </button>
                </div>
                <p className="text-[11px] leading-5 text-muted-foreground">
                  نرسل هذا الرابط تلقائياً مع الفاتورة لتحديث حالة الدفع بشكل موثوق.
                </p>
              </div>
            )}
          </div>
        )}

        {isPaymob && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label htmlFor="paymob-integration-id" className="text-sm font-medium">Card Integration ID</label>
                <AppInput
                  id="paymob-integration-id"
                  type="number"
                  min="1"
                  step="1"
                  dir="ltr"
                  value={integrationId}
                  onChange={(event) => setIntegrationId(event.target.value)}
                  placeholder="رقم تكامل البطاقات"
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="paymob-iframe-id" className="text-sm font-medium">Iframe ID</label>
                <AppInput
                  id="paymob-iframe-id"
                  type="number"
                  min="1"
                  step="1"
                  dir="ltr"
                  value={iframeId}
                  onChange={(event) => setIframeId(event.target.value)}
                  placeholder="رقم صفحة الدفع"
                />
              </div>
            </div>
            <p className="rounded-xl bg-muted/50 p-3 text-xs leading-6 text-muted-foreground">
              أدخل API Key وHMAC Secret وCard Integration ID وIframe ID من لوحة Paymob، واختر البيئة المطابقة
              لبيانات التكامل. لقبول Visa أو Mastercard الدولية،
              تأكد من تفعيلها لحسابك لدى Paymob؛ إتاحة البطاقات الدولية تخضع لموافقة وإعدادات حساب التاجر.
            </p>
          </>
        )}

        {(isPayPal || isPaymob) && (
          <p className="rounded-xl bg-muted/50 p-3 text-xs leading-6 text-muted-foreground">
            قد يتم تحويل مبلغ سعر الدورة إلى عملة تدعمها البوابة قبل الدفع (مثلاً تحويل الجنيه إلى دولار لـ PayPal)
            مع تسجيل سعر التحويل. تأكد من أن حسابك وتكامل البوابة يدعمان العملة الناتجة؛
            قد ترفض البوابة العملية إذا لم تكن تلك العملة مفعّلة لحساب التاجر.
          </p>
        )}

        <div className="flex justify-end">
          <AppButton onClick={handleSave} loading={updateSettings.isPending}>
            <Save className="ms-1 h-4 w-4" /> حفظ إعدادات {title}
          </AppButton>
        </div>
      </AppCardContent>
    </AppCard>
  );
}

function PaymentGatewaySettingsPage() {
  const { data: settings, isLoading, isError, refetch } = usePaymentGatewaySettings();

  if (isLoading) return <AppLoadingState />;
  if (isError || !settings) return <AppErrorState onRetry={() => refetch()} />;

  return (
    <AppPage maxWidth="lg">
      <AppPageHeader
        title="بوابات الدفع"
        description="اربط بوابات الدفع الخاصة بأكاديميتك واختر ما تريد إتاحته للطلاب."
      />
      <AppDivider className="mb-8" />

      <div className="space-y-6">
        <GatewayCard provider="fawaterk" settings={settings.fawaterk} />
        <GatewayCard provider="paypal" settings={settings.paypal} />
        <GatewayCard provider="paymob" settings={settings.paymob} />
      </div>
    </AppPage>
  );
}

export default PaymentGatewaySettingsPage;
