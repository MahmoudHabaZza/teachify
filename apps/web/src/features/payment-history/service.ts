import api from "@/services/api/axios";
import type { PaymentHistoryFilters, PaymentHistoryResponse } from "./types";

export const paymentHistoryService = {
  async list(filters: PaymentHistoryFilters): Promise<PaymentHistoryResponse> {
    const { data } = await api.get<PaymentHistoryResponse>("/teacher/payment-history", {
      params: {
        ...filters,
        per_page: 20,
      },
    });
    return data;
  },
};
