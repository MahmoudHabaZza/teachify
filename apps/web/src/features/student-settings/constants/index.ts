import type { NotificationPreferenceDraft } from "../types";

export const STUDENT_NOTIFICATION_TYPES = [
  { type: "session.scheduled", label: "جدولة جلسة جديدة", hint: "عند حجز جلسة مع مدربك" },
  { type: "session.rescheduled", label: "تغيير موعد جلسة", hint: "عند تعديل موعد جلسة محجوزة" },
  { type: "session.cancelled", label: "إلغاء جلسة", hint: "عند إلغاء جلسة من قبل المدرب" },
  { type: "session.reminder", label: "تذكير بالجلسة", hint: "قبل بدء الجلسة بوقت قريب" },
] as const;

/** Defaults mirror the backend NotificationPreferenceService when no row exists yet. */
export function defaultPreference(type: string): NotificationPreferenceDraft {
  return {
    notification_type: type,
    in_app_enabled: true,
    email_enabled: false,
    whatsapp_enabled: false,
  };
}

export const COMMON_TIMEZONES = [
  { value: "Africa/Cairo", label: "القاهرة (GMT+2)" },
  { value: "Asia/Riyadh", label: "الرياض (GMT+3)" },
  { value: "Asia/Dubai", label: "دبي (GMT+4)" },
  { value: "Asia/Amman", label: "عمّان (GMT+3)" },
  { value: "Asia/Beirut", label: "بيروت (GMT+3)" },
  { value: "Asia/Baghdad", label: "بغداد (GMT+3)" },
  { value: "Europe/Istanbul", label: "إسطنبول (GMT+3)" },
  { value: "UTC", label: "التوقيت العالمي (UTC)" },
] as const;
