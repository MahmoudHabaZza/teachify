import api from "@/services/api/axios";
import type { CoursesPageSettings } from "./types";

export const coursesPageService = {
  async getPublicCoursesPage() {
    const { data } = await api.get<{
      coursesPage: Partial<CoursesPageSettings> | null;
    }>("/public/courses-page");
    return data.coursesPage;
  },

  async getCoursesPageSettings() {
    const { data } = await api.get<{
      values: { coursesPage?: Partial<CoursesPageSettings> };
    }>("/settings/homepage");
    return data.values.coursesPage ?? null;
  },

  async updateCoursesPageSettings(coursesPage: CoursesPageSettings) {
    const { data } = await api.put("/settings/homepage", {
      values: { coursesPage },
    });
    return data;
  },
};
