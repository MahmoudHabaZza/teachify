"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { ChangePasswordModal } from "@/features/auth/components/ChangePasswordModal";
import api from "@/services/api/axios";
import type { CurrentUserResponse } from "@/types/auth.types";

const passwordPolicyKey = ["tenant-auth", "password-policy"];

export function RequiredPasswordChangeGate() {
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const isTeacherDashboard = pathname.startsWith("/teacher");
  const [passwordChanged, setPasswordChanged] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const { data } = useQuery({
    queryKey: passwordPolicyKey,
    queryFn: async () => {
      const { data: currentUser } = await api.get<CurrentUserResponse>("/tenant/auth/me");
      return currentUser;
    },
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: true,
    enabled: isTeacherDashboard,
  });

  const required = data?.membership.must_change_password === true;
  const open = isTeacherDashboard && !acknowledged && (required || passwordChanged);

  return (
    <ChangePasswordModal
      open={open}
      onClose={() => {
        if (passwordChanged) setAcknowledged(true);
      }}
      onSuccess={() => {
        setPasswordChanged(true);
        void queryClient.invalidateQueries({ queryKey: passwordPolicyKey });
      }}
    />
  );
}