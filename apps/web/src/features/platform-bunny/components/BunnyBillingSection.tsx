"use client";

import { DollarSign } from "lucide-react";
import { StudioInput, StudioSurfaceCard } from "@/components/studio";
import { bunnyMessages as m } from "../messages";
import type { BunnySectionProps } from "../types";

export function BunnyBillingSection({ draft, onChange }: BunnySectionProps) {
  return (
    <StudioSurfaceCard variant="default" padding="lg" className="border-studio-border">
      <div className="mb-5 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-studio-accent-soft text-studio-accent">
          <DollarSign className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-base font-semibold text-studio-fg">{m.navBilling}</h3>
          <p className="text-sm text-studio-fg-muted">
            إعدادات الفوترة ومفاتيح API للوصول إلى بيانات الاستخدام والتكلفة.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <StudioInput
          label={m.billingApiKey}
          hint={m.billingApiKeyHint}
          type="password"
          autoComplete="new-password"
          placeholder="••••••••"
          value={draft.billingApiKeyValue ?? ""}
          onChange={(e) => onChange({ billingApiKeyValue: e.target.value })}
        />
        <StudioInput
          label={m.pullZoneId}
          hint={m.pullZoneIdHint}
          type="number"
          placeholder="123456"
          value={draft.pullZoneId ?? ""}
          onChange={(e) => onChange({ pullZoneId: e.target.value ? parseInt(e.target.value, 10) : null })}
        />
        <StudioInput
          label={m.storageZoneId}
          hint={m.storageZoneIdHint}
          type="number"
          placeholder="123456"
          value={draft.storageZoneId ?? ""}
          onChange={(e) => onChange({ storageZoneId: e.target.value ? parseInt(e.target.value, 10) : null })}
        />
        <StudioInput
          label={m.billingCurrency}
          placeholder="USD"
          value={draft.billingCurrency ?? "USD"}
          onChange={(e) => onChange({ billingCurrency: e.target.value })}
        />
        <StudioInput
          label={m.accountId}
          type="text"
          autoComplete="off"
          placeholder="abc123xyz"
          value={draft.accountId ?? ""}
          onChange={(e) => onChange({ accountId: e.target.value || null })}
        />
      </div>

      <div className="mt-5 border-t border-studio-border pt-4 text-sm text-studio-fg-muted">
        <p className="mb-2 font-medium">متطلبات مفاتيح API:</p>
        <ul className="list-inside list-disc space-y-1 text-xs">
          <li><strong>مفتاح API العام (api_key):</strong> نطاقا <code>StorageZone.Read</code> و<code>StorageZone.Update</code> لعمليات التخزين.</li>
          <li><strong>مفتاح API للبث (stream_api_key):</strong> نطاقا <code>VideoLibrary.Read</code> و<code>VideoLibrary.Update</code> لمكتبات البث.</li>
          <li><strong>مفتاح API للفوترة (billing_api_key):</strong> نطاق <code>Billing.Read</code> للوصول إلى نقاط نهاية <code>/billing</code> و<code>/billing/summary</code> و<code>/statistics</code>.</li>
          <li>يمكن استخدام مفتاح واحد بنطاقات متعددة، لكن يُفضّل فصل المفاتيح للأمان.</li>
          <li>معرّفا Pull Zone وStorage Zone مطلوبان لمطابقة الفواتير وإحصاءات السحب.</li>
        </ul>
      </div>
    </StudioSurfaceCard>
  );
}
