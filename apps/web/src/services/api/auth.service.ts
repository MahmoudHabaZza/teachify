import api from "./axios";
import type {
  CurrentUserResponse,
  LoginRequest,
  LoginResponse,
  LogoutResponse,
  RefreshRequest,
  RefreshResponse,
} from "@/types/auth.types";

const AUTH_REQUEST_TIMEOUT_MS = 45_000;

export const authService = {
  async login(payload: LoginRequest): Promise<LoginResponse> {
    const { data } = await api.post<LoginResponse>("/tenant/auth/login", payload, { timeout: AUTH_REQUEST_TIMEOUT_MS });
    return data;
  },

  async refresh(payload: RefreshRequest): Promise<RefreshResponse> {
    const { data } = await api.post<RefreshResponse>("/tenant/auth/refresh", payload);
    return data;
  },

  async me(): Promise<CurrentUserResponse> {
    const { data } = await api.get<CurrentUserResponse>("/tenant/auth/me");
    return data;
  },

  async logout(): Promise<LogoutResponse> {
    const { data } = await api.post<LogoutResponse>("/tenant/auth/logout");
    return data;
  },
};
