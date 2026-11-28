export { StudentSettingsView } from "./components/StudentSettingsView";
export {
  studentSettingsKeys,
  useStudentSettings,
  useStudentNotificationPreferences,
  useUpdateStudentSettings,
  useUpdateStudentNotificationPreferences,
} from "./hooks";
export { studentSettingsService } from "./services";
export type {
  StudentSettings,
  StudentSettingsUpdate,
  NotificationPreferenceRecord,
  NotificationPreferenceDraft,
} from "./types";
