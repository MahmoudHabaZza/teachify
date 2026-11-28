import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { studentSettingsService } from "../services";
import type {
  NotificationPreferenceDraft,
  StudentSettingsUpdate,
} from "../types";

export const studentSettingsKeys = {
  all: ["student-settings"] as const,
  details: () => [...studentSettingsKeys.all, "details"] as const,
  notificationPreferences: () =>
    [...studentSettingsKeys.all, "notification-preferences"] as const,
};

export function useStudentSettings() {
  return useQuery({
    queryKey: studentSettingsKeys.details(),
    queryFn: () => studentSettingsService.get(),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
}

export function useStudentNotificationPreferences() {
  return useQuery({
    queryKey: studentSettingsKeys.notificationPreferences(),
    queryFn: () => studentSettingsService.listNotificationPreferences(),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
}

export function useUpdateStudentSettings() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: StudentSettingsUpdate) =>
      studentSettingsService.update(payload),
    onSuccess: (settings) => {
      queryClient.setQueryData(studentSettingsKeys.details(), settings);
    },
  });
}

export function useUpdateStudentNotificationPreferences() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (preferences: NotificationPreferenceDraft[]) =>
      studentSettingsService.updateNotificationPreferences(preferences),
    onSuccess: (preferences) => {
      queryClient.setQueryData(
        studentSettingsKeys.notificationPreferences(),
        preferences,
      );
    },
  });
}
