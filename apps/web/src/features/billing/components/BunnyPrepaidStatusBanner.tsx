"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Ban } from "lucide-react";
import { api } from "@/services/api";

type WalletResponse = {
  wallet?: { balance?: string; currency?: string };
  bunny_prepaid?: {
    service_state?: "none" | "active" | "low" | "paused";
    service_paused?: boolean;
    remaining_usd?: string;
    low_balance_threshold_usd?: string;
    shortfall_usd?: string;
    message?: string | null;
  };
};

export function BunnyPrepaidStatusBanner() {
  const [status, setStatus] = useState<NonNullable<WalletResponse["bunny_prepaid"]> | null>(null);

  useEffect(() => {
    let active = true;
    api.get<WalletResponse>("/teacher/billing/wallet")
      .then(({ data }) => { if (active) setStatus(data.bunny_prepaid ?? null); })
      .catch(() => { /* Billing status is advisory here; API enforces the hard stop. */ });
    return () => { active = false; };
  }, []);

  if (!status || status.service_state === "none" || status.service_state === "active") return null;
  const paused = status.service_state === "paused" || status.service_paused;

  return (
    <div
      role="alert"
      className={`mb-4 flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm ${
        paused ? "border-destructive/40 bg-destructive/10 text-destructive"
               : "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
      }`}
    >
      {paused ? <Ban className="mt-0.5 h-5 w-5 shrink-0"/> : <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0"/>}
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {paused ? "رصيد Bunny المخصص انتهى — الخدمة متوقفة" : "رصيد Bunny المخصص قارب على النفاد"}
        </p>
        <p className="mt-0.5 text-xs opacity-90">
          {status.message ?? `المتبقي: $${status.remaining_usd ?? "0.00"} · حد التنبيه: $${status.low_balance_threshold_usd ?? "2.00"}`}
        </p>
      </div>
      {paused && <span className="shrink-0 rounded-full bg-destructive/15 px-2 py-0.5 text-[11px] font-bold">0.00 USD</span>}
    </div>
  );
}
