"use client";

import { useAuth } from "@/providers/AuthProvider";

/**
 * Convenience accessors for the current user and auth status.
 */
export function useCurrentUser() {
  const { user, status, isHydrated, isBootstrapping } = useAuth();

  const isAuthenticated = status === "authenticated";
  const isAuthResolved =
    isHydrated &&
    !isBootstrapping &&
    (status === "authenticated" || status === "unauthenticated");

  return { user, status, isAuthenticated, isAuthResolved };
}

export function useAuthStatus() {
  const { status } = useAuth();

  return status;
}
