"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { studentsService } from "../services";
import { STUDENTS_QUERY_KEY } from "../constants";
import type { StudentFilterParams, CreateStudentPayload, InviteStudentPayload } from "../types";

export function useStudents(params?: StudentFilterParams, instructorToken?: string | null) {
  return useQuery({
    queryKey: [STUDENTS_QUERY_KEY, "list", instructorToken ? "instructor" : "tenant", params],
    queryFn: () => studentsService.list(params, instructorToken),
  });
}

export function useStudentMetrics(instructorToken?: string | null) {
  return useQuery({
    queryKey: [STUDENTS_QUERY_KEY, "metrics", instructorToken ? "instructor" : "tenant"],
    queryFn: () => studentsService.getMetrics(instructorToken),
  });
}

export function useStudent(id: string | null) {
  return useQuery({
    queryKey: [STUDENTS_QUERY_KEY, "detail", id],
    queryFn: () => studentsService.getById(id!),
    enabled: !!id,
  });
}

export function useStudentEnrollments(id: string | null) {
  return useQuery({
    queryKey: [STUDENTS_QUERY_KEY, "enrollments", id],
    queryFn: () => studentsService.getEnrollments(id!),
    enabled: !!id,
  });
}

export function useStudentAnalytics(id: string | null) {
  return useQuery({
    queryKey: [STUDENTS_QUERY_KEY, "analytics", id],
    queryFn: () => studentsService.getAnalytics(id!),
    enabled: !!id,
  });
}

export function useCreateStudent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateStudentPayload) => studentsService.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [STUDENTS_QUERY_KEY] });
    },
  });
}

export function useInviteStudent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: InviteStudentPayload) => studentsService.invite(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [STUDENTS_QUERY_KEY] });
    },
  });
}

export function useDeleteStudent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ban }: { id: string; ban: boolean }) => studentsService.delete(id, ban),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [STUDENTS_QUERY_KEY] });
    },
  });
}

export function useBulkDeleteStudents() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ ids, ban }: { ids: string[]; ban: boolean }) => studentsService.bulkDelete(ids, ban),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [STUDENTS_QUERY_KEY] });
    },
  });
}

export function useActivateStudent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => studentsService.activate(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [STUDENTS_QUERY_KEY] });
    },
  });
}

export function useSuspendStudent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => studentsService.suspend(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [STUDENTS_QUERY_KEY] });
    },
  });
}

export function useBulkActivateStudents() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => studentsService.bulkActivate(ids),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [STUDENTS_QUERY_KEY] });
    },
  });
}

export function useBulkSuspendStudents() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => studentsService.bulkSuspend(ids),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [STUDENTS_QUERY_KEY] });
    },
  });
}
