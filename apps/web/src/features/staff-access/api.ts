import api from "@/services/api/axios";

export interface StaffPermission {
  id: string;
  slug: string;
  name: string;
  description?: string | null;
}

export interface StaffRole {
  id: string;
  name: string;
  slug: string;
  permissions: StaffPermission[];
  members_count: number;
}

export interface StaffMemberRole {
  id: string;
  name: string;
  slug: string;
  permissions?: StaffPermission[];
}

export interface StaffMember {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  department: string | null;
  jobTitle: string | null;
  status: string;
  must_change_password: boolean;
  roles: StaffMemberRole[];
  direct_permission_slugs: string[];
  permissions: string[];
  created_at: string | null;
}

export interface StaffMembersResponse {
  members: StaffMember[];
  meta: { current_page: number; last_page: number; total: number };
  stats: { total: number; active: number; suspended: number };
}

export interface StaffMemberPayload {
  name: string;
  email: string;
  phone?: string;
  department?: string;
  job_title?: string;
  password?: string;
  role_ids?: number[];
  direct_permission_slugs?: string[];
  must_change_password?: boolean;
}

export interface StaffRolePayload {
  name: string;
  permission_slugs: string[];
}

export const staffAccessApi = {
  async catalog(): Promise<Record<string, StaffPermission[]>> {
    const { data } = await api.get<{ modules: Record<string, StaffPermission[]> }>("/staff/catalog");
    return data.modules;
  },

  async members(params: { search?: string; status?: string; page?: number; per_page?: number }): Promise<StaffMembersResponse> {
    const { data } = await api.get<StaffMembersResponse>("/staff/members", { params });
    return data;
  },

  async createMember(payload: StaffMemberPayload): Promise<StaffMember> {
    const { data } = await api.post<{ member: StaffMember }>("/staff/members", payload);
    return data.member;
  },

  async updateMember(id: string, payload: StaffMemberPayload): Promise<StaffMember> {
    const { data } = await api.put<{ member: StaffMember }>(`/staff/members/${id}`, payload);
    return data.member;
  },

  async updateMemberStatus(id: string, status: "active" | "suspended"): Promise<void> {
    await api.post(`/staff/members/${id}/status`, { status });
  },

  async deleteMember(id: string): Promise<void> {
    await api.delete(`/staff/members/${id}`);
  },

  async roles(): Promise<StaffRole[]> {
    const { data } = await api.get<{ roles: StaffRole[] }>("/staff/roles");
    return data.roles;
  },

  async createRole(payload: StaffRolePayload): Promise<StaffRole> {
    const { data } = await api.post<{ role: StaffRole }>("/staff/roles", payload);
    return data.role;
  },

  async updateRole(id: string, payload: StaffRolePayload): Promise<StaffRole> {
    const { data } = await api.put<{ role: StaffRole }>(`/staff/roles/${id}`, payload);
    return data.role;
  },

  async deleteRole(id: string): Promise<void> {
    await api.delete(`/staff/roles/${id}`);
  },
};