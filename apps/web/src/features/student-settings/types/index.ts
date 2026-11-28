/** Student-owned preferences (not personal profile data). */
export interface StudentSettings {
  locale: string;
  timezone: string;
}

export interface StudentSettingsUpdate {
  timezone?: string;
  locale?: string;
}

export interface NotificationPreferenceRecord {
  id: number;
  tenant_id: number;
  tenant_user_id: number;
  notification_type: string;
  in_app_enabled: boolean;
  email_enabled: boolean;
  whatsapp_enabled: boolean;
}

export interface NotificationPreferenceDraft {
  notification_type: string;
  in_app_enabled: boolean;
  email_enabled: boolean;
  whatsapp_enabled: boolean;
}
