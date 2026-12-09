import api from "@/services/api/axios";
import type { DashboardQueryParams, TeacherDashboardData } from "../types";

export const dashboardService = {
  async getStats(
    params: DashboardQueryParams = {},
    tenantId: number,
  ): Promise<TeacherDashboardData> {
    const { data } = await api.get<TeacherDashboardData>("/dashboard/stats", {
      params,
      headers: {
        "X-Tenant-ID": String(tenantId),
        "Cache-Control": "no-cache",
      },
    });

    if (Number(data.tenant_id) !== tenantId) {
      throw new Error("Dashboard statistics came from a different tenant.");
    }

    return data;
  },
};
