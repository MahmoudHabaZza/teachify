"use client";

import { useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Plus, Download, Trash2, Ban, UserCheck } from "lucide-react";
import { toast } from "sonner";
import {
  AppPage,
  AppPageHeader,
  AppSection,
  AppDivider,
  AppButton,
  AppPagination,
  AppDropdownMenu,
  AppDropdownMenuTrigger,
  AppDropdownMenuContent,
  AppDropdownMenuItem,
  AppDropdownMenuSeparator,
  AppConfirmDialog,
} from "@/components/ui";
import {
  useStudents,
  useStudentMetrics,
  useDeleteStudent,
  useBulkDeleteStudents,
  useActivateStudent,
  useSuspendStudent,
  useBulkActivateStudents,
  useBulkSuspendStudents,
} from "../hooks";
import { StudentMetricCards } from "./StudentMetricCards";
import { StudentToolbar } from "./StudentToolbar";
import { StudentTable } from "./StudentTable";
import { StudentCreateDrawer } from "./StudentCreateDrawer";
import { StudentEmptyState } from "./StudentEmptyState";
import { StudentLoadingState } from "./StudentLoadingState";
import { StudentErrorState } from "./StudentErrorState";
import { STUDENT_STATUS_CONFIG } from "../constants";
import type { Student, StudentStatus } from "../types";

function csvCell(value: string): string {
  const safeValue = /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safeValue.replaceAll('"', '""')}"`;
}

function exportStudentsToCSV(students: Student[]) {
  const headers = ["الاسم", "البريد", "الهاتف", "عدد الكورسات", "المكتملة", "الحالة", "آخر نشاط", "تاريخ الانضمام"];
  const rows = students.map((student) => [
    student.fullName,
    student.email,
    student.phone,
    String(student.enrolledCoursesCount),
    String(student.completedCoursesCount),
    STUDENT_STATUS_CONFIG[student.status].label,
    student.lastActivityAt ? new Date(student.lastActivityAt).toLocaleDateString("ar") : "—",
    new Date(student.createdAt).toLocaleDateString("ar"),
  ]);
  const csv = [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `students_${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

interface StudentsWorkspaceProps {
  /** When provided, all reads are routed through the instructor-scoped API. */
  instructorToken?: string | null;
}

function StudentsWorkspace({ instructorToken }: StudentsWorkspaceProps) {
  const router = useRouter();
  const readOnly = Boolean(instructorToken);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StudentStatus | "all">("all");
  const [sort, setSort] = useState("created_at");
  const [page, setPage] = useState(1);
  const [createDrawerOpen, setCreateDrawerOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);

  const params = useMemo(
    () => ({
      search: search || undefined,
      status: statusFilter,
      sort: sort as "created_at" | "last_login_at" | "last_accessed_at",
      page,
      per_page: 25,
    }),
    [search, statusFilter, sort, page],
  );

  const studentsQuery = useStudents(params, instructorToken);
  const metricsQuery = useStudentMetrics(instructorToken);
  const deleteStudent = useDeleteStudent();
  const bulkDelete = useBulkDeleteStudents();
  const activateStudent = useActivateStudent();
  const suspendStudent = useSuspendStudent();
  const bulkActivate = useBulkActivateStudents();
  const bulkSuspend = useBulkSuspendStudents();

  const students = useMemo(() => studentsQuery.data?.data ?? [], [studentsQuery.data]);
  const isLoading = studentsQuery.isLoading || metricsQuery.isLoading;
  const isError = studentsQuery.isError;

  const hasFilters = !!search || statusFilter !== "all" || sort !== "created_at";

  const handleSearchChange = useCallback((value: string) => {
    setSearch(value);
    setPage(1);
  }, []);

  const handleStatusChange = useCallback((value: StudentStatus | "all") => {
    setStatusFilter(value);
    setPage(1);
  }, []);

  const handleSortChange = useCallback((value: string) => {
    setSort(value);
    setPage(1);
  }, []);

  const handleView = useCallback(
    (student: Student) => {
      if (instructorToken) {
        setSelectedStudent(student);
        return;
      }
      router.push(`/teacher/students/${student.id}`);
    },
    [instructorToken, router],
  );

  const handleActivate = useCallback(
    (student: Student) => {
      activateStudent.mutate(student.id, {
        onSuccess: () => toast.success(`تم تفعيل الطالب ${student.fullName}`),
        onError: () => toast.error("حدث خطأ أثناء تفعيل الطالب"),
      });
    },
    [activateStudent],
  );

  const handleSuspend = useCallback(
    (student: Student) => {
      suspendStudent.mutate(student.id, {
        onSuccess: () => toast.success(`تم إيقاف الطالب ${student.fullName}`),
        onError: () => toast.error("حدث خطأ أثناء إيقاف الطالب"),
      });
    },
    [suspendStudent],
  );

  const handleDelete = useCallback((student: Student) => {
    setDeleteTarget(student);
    setDeleteOpen(true);
  }, []);

  const confirmDelete = useCallback(() => {
    if (!deleteTarget) return;
    deleteStudent.mutate({ id: deleteTarget.id, ban: false }, {
      onSuccess: () => {
        toast.success(`تم حذف الطالب ${deleteTarget.fullName}`);
        setDeleteOpen(false);
        setDeleteTarget(null);
      },
      onError: () => toast.error("حدث خطأ أثناء حذف الطالب"),
    });
  }, [deleteTarget, deleteStudent]);

  const handleBulkAction = useCallback(
    (action: string) => {
      if (selectedIds.size === 0) return;
      const ids = Array.from(selectedIds);
      switch (action) {
        case "delete":
          setBulkDeleteOpen(true);
          return;
        case "suspend":
          bulkSuspend.mutate(ids, {
            onSuccess: () => toast.success(`تم إيقاف ${ids.length} طالب`),
            onError: () => toast.error("حدث خطأ أثناء الإيقاف الجماعي"),
          });
          break;
        case "activate":
          bulkActivate.mutate(ids, {
            onSuccess: () => toast.success(`تم تفعيل ${ids.length} طالب`),
            onError: () => toast.error("حدث خطأ أثناء التفعيل الجماعي"),
          });
          break;
      }
      setSelectedIds(new Set());
    },
    [selectedIds, bulkSuspend, bulkActivate],
  );

  const confirmBulkDelete = useCallback(() => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    bulkDelete.mutate({ ids, ban: false }, {
      onSuccess: () => {
        toast.success(`تم حذف ${ids.length} طالب`);
        setBulkDeleteOpen(false);
        setSelectedIds(new Set());
      },
      onError: () => toast.error("حدث خطأ أثناء الحذف الجماعي"),
    });
  }, [selectedIds, bulkDelete]);

  const handleSelectToggle = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const handleSelectAll = useCallback(() => {
    setSelectedIds((prev) => {
      if (students.length > 0 && prev.size === students.length) return new Set();
      return new Set(students.map((s) => s.id));
    });
  }, [students]);

  return (
    <AppPage maxWidth="xl">
      <AppPageHeader
        title="إدارة الطلاب"
        description="عرض جميع حسابات الطلاب وإدارة الكورسات المفتوحة لكل طالب"
        actions={
          <>
            {!readOnly && (
              <AppDropdownMenu>
                <AppDropdownMenuTrigger asChild>
                  <AppButton variant="outline" size="sm" disabled={selectedIds.size === 0}>
                    إجراءات جماعية ({selectedIds.size})
                  </AppButton>
                </AppDropdownMenuTrigger>
                <AppDropdownMenuContent align="end" className="w-48">
                  <AppDropdownMenuItem onClick={() => handleBulkAction("activate")}>
                    <UserCheck className="h-4 w-4" />
                    تفعيل
                  </AppDropdownMenuItem>
                  <AppDropdownMenuItem onClick={() => handleBulkAction("suspend")}>
                    <Ban className="h-4 w-4" />
                    إيقاف
                  </AppDropdownMenuItem>
                  <AppDropdownMenuSeparator />
                  <AppDropdownMenuItem
                    onClick={() => handleBulkAction("delete")}
                    className="text-destructive focus:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                    حذف
                  </AppDropdownMenuItem>
                </AppDropdownMenuContent>
              </AppDropdownMenu>
            )}
            <AppButton variant="outline" size="sm" onClick={() => exportStudentsToCSV(students)}>
              <Download className="h-4 w-4" />
              تصدير
            </AppButton>
            {!readOnly && (
              <AppButton size="sm" onClick={() => setCreateDrawerOpen(true)}>
                <Plus className="h-4 w-4" />
                إضافة طالب
              </AppButton>
            )}
          </>
        }
      />

      <AppDivider className="mb-8" />

      <AppSection>
        <StudentMetricCards data={metricsQuery.data} loading={metricsQuery.isLoading} />
      </AppSection>

      <AppSection>
        {isError ? (
          <StudentErrorState onRetry={() => studentsQuery.refetch()} />
        ) : isLoading ? (
          <StudentLoadingState />
        ) : students.length === 0 && !hasFilters ? (
          <StudentEmptyState
            hasFilters={false}
            onCreate={readOnly ? undefined : () => setCreateDrawerOpen(true)}
          />
        ) : (
          <>
            <div className="mb-4">
              <StudentToolbar
                search={search}
                onSearchChange={handleSearchChange}
                statusFilter={statusFilter}
                onStatusChange={handleStatusChange}
                sort={sort}
                onSortChange={handleSortChange}
                onRefresh={() => studentsQuery.refetch()}
                refreshing={studentsQuery.isRefetching}
              />
            </div>
            {!readOnly && selectedIds.size > 0 && (
              <div className="mb-4 flex items-center gap-3 rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-2">
                <span className="text-sm text-muted-foreground">
                  تم تحديد <span className="font-semibold text-foreground">{selectedIds.size}</span> طالب
                </span>
                <div className="me-auto flex items-center gap-2">
                  <AppButton
                    variant="destructive"
                    size="sm"
                    onClick={() => setBulkDeleteOpen(true)}
                    loading={bulkDelete.isPending}
                  >
                    <Trash2 className="h-4 w-4" />
                    حذف المحددة
                  </AppButton>
                  <AppButton variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())}>
                    إلغاء التحديد
                  </AppButton>
                </div>
              </div>
            )}
            {students.length === 0 ? (
              <StudentEmptyState
                hasFilters
                onCreate={readOnly ? undefined : () => setCreateDrawerOpen(true)}
              />
            ) : (
              <StudentTable
                students={students}
                selectedIds={selectedIds}
                onSelectToggle={handleSelectToggle}
                onSelectAll={handleSelectAll}
                onView={handleView}
                onActivate={handleActivate}
                onSuspend={handleSuspend}
                onDelete={handleDelete}
                readOnly={readOnly}
              />
            )}
            {students.length > 0 && (
              <div className="mt-4">
                <AppPagination
                  currentPage={studentsQuery.data?.currentPage ?? 1}
                  lastPage={studentsQuery.data?.lastPage ?? 1}
                  total={studentsQuery.data?.total ?? 0}
                  onPageChange={setPage}
                />
              </div>
            )}
          </>
        )}
      </AppSection>

      {!readOnly && (
        <>
          <StudentCreateDrawer open={createDrawerOpen} onOpenChange={setCreateDrawerOpen} />

          <AppConfirmDialog
            open={deleteOpen}
            onOpenChange={setDeleteOpen}
            title="حذف الطالب"
            description={
              deleteTarget ? `هل أنت متأكد من حذف الطالب "${deleteTarget.fullName}"؟ لا يمكن التراجع عن هذا الإجراء.` : ""
            }
            confirmLabel="حذف"
            destructive
            loading={deleteStudent.isPending}
            onConfirm={confirmDelete}
          />

          <AppConfirmDialog
            open={bulkDeleteOpen}
            onOpenChange={setBulkDeleteOpen}
            title="حذف الطلاب المحددين"
            description={`هل أنت متأكد من حذف ${selectedIds.size} طالب؟ لا يمكن التراجع عن هذا الإجراء.`}
            confirmLabel="حذف"
            destructive
            loading={bulkDelete.isPending}
            onConfirm={confirmBulkDelete}
          />
        </>
      )}

      {readOnly && selectedStudent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-studio-overlay p-4"
          role="presentation"
          onClick={() => setSelectedStudent(null)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="instructor-student-title"
            className="w-full max-w-lg rounded-2xl border border-studio-border bg-studio-panel p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="instructor-student-title" className="text-lg font-bold">{selectedStudent.fullName}</h2>
                <p className="mt-1 text-sm text-studio-fg-muted" dir="ltr">{selectedStudent.email}</p>
              </div>
              <button
                type="button"
                className="rounded-lg border px-3 py-1.5 text-sm"
                onClick={() => setSelectedStudent(null)}
              >
                إغلاق
              </button>
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-4 text-sm">
              <div><dt className="text-studio-fg-muted">الهاتف</dt><dd className="mt-1" dir="ltr">{selectedStudent.phone || "—"}</dd></div>
              <div><dt className="text-studio-fg-muted">هاتف ولي الأمر</dt><dd className="mt-1" dir="ltr">{selectedStudent.parentPhone || "—"}</dd></div>
              <div><dt className="text-studio-fg-muted">حالة الحساب</dt><dd className="mt-1">{STUDENT_STATUS_CONFIG[selectedStudent.status].label}</dd></div>
              <div><dt className="text-studio-fg-muted">النوع</dt><dd className="mt-1">{selectedStudent.gender || "—"}</dd></div>
              <div><dt className="text-studio-fg-muted">المحافظة / المدينة</dt><dd className="mt-1">{[selectedStudent.governorate, selectedStudent.city].filter(Boolean).join("، ") || "—"}</dd></div>
              <div><dt className="text-studio-fg-muted">دوراتك المسجل بها</dt><dd className="mt-1">{selectedStudent.enrolledCoursesCount}</dd></div>
              <div><dt className="text-studio-fg-muted">دورات مكتملة</dt><dd className="mt-1">{selectedStudent.completedCoursesCount}</dd></div>
              <div><dt className="text-studio-fg-muted">آخر دخول</dt><dd className="mt-1">{selectedStudent.lastLoginAt ? new Intl.DateTimeFormat("ar", { dateStyle: "medium" }).format(new Date(selectedStudent.lastLoginAt)) : "—"}</dd></div>
              <div><dt className="text-studio-fg-muted">آخر نشاط</dt><dd className="mt-1">{selectedStudent.lastActivityAt ? new Intl.DateTimeFormat("ar", { dateStyle: "medium" }).format(new Date(selectedStudent.lastActivityAt)) : "—"}</dd></div>
            </dl>
          </section>
        </div>
      )}
    </AppPage>
  );
}

export { StudentsWorkspace };
