import api from "@/services/api/axios";
import { tenantStudentFetch } from "@/services/api/tenant-student-fetch";
import { formatCatalogCourse, formatCatalogCoursesResponse } from "./format";
import { buildCatalogParams } from "./params";
import type { CatalogCoursesResponse, CatalogFilters, StudentEnrolledCourse } from "./types";

export const catalogService = {
  /** Public catalog of published courses with filters + pagination. */
  async getCourses(
    filters: CatalogFilters = {},
    page = 1,
  ): Promise<CatalogCoursesResponse> {
    const { data } = await api.get("/public/courses", {
      params: buildCatalogParams(filters, page),
    });
    return formatCatalogCoursesResponse(data);
  },

  /** Authenticated student's enrolled course IDs + slugs. Falls back to an empty list for unauthenticated visitors. */
  async getEnrolledCourses(): Promise<StudentEnrolledCourse[]> {
    try {
      const json = await tenantStudentFetch<{ data?: { id: string; slug: string }[] }>("/student/courses");
      return (json.data ?? []).map((item) => ({
        id: String(item.id),
        slug: String(item.slug),
      }));
    } catch {
      return [];
    }
  },

  /** Formatter exposed for other consumers (e.g. list pages reusing the card). */
  formatCourse: formatCatalogCourse,
};
