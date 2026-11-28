import { tenantStudentFetch } from "@/services/api/tenant-student-fetch";
import type {
  NotificationPreferenceDraft,
  NotificationPreferenceRecord,
  StudentSettings,
  StudentSettingsUpdate,
} from "../types";

export const studentSettingsService = {
  async get(): Promise<StudentSettings> {
    const json = await tenantStudentFetch<{ data: StudentSettings }>(
      "/student/settings",
    );
    return json.data;
  },

  async update(payload: StudentSettingsUpdate): Promise<StudentSettings> {
    const json = await tenantStudentFetch<{
      data: StudentSettings;
      message: string;
    }>("/student/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return json.data;
  },

  async listNotificationPreferences(): Promise<NotificationPreferenceRecord[]> {
    const json = await tenantStudentFetch<{
      preferences: NotificationPreferenceRecord[];
    }>("/notification-preferences");
    return json.preferences ?? [];
  },

  async updateNotificationPreferences(
    preferences: NotificationPreferenceDraft[],
  ): Promise<NotificationPreferenceRecord[]> {
    const json = await tenantStudentFetch<{
      message: string;
      preferences: NotificationPreferenceRecord[];
    }>("/notification-preferences", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ preferences }),
    });
    return json.preferences ?? [];
  },
};
