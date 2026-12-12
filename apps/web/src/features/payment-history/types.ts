export type PaymentHistoryStatus = "pending" | "paid" | "failed" | "expired";
export type PaymentHistoryType = "wallet_topup" | "course_purchase";
export type PaymentHistoryProvider = "fawaterk" | "paymob" | "paypal";

export interface PaymentHistoryItem {
  id: number;
  reference: string;
  provider_reference: string | null;
  student_name: string | null;
  student_email: string | null;
  student_phone: string | null;
  payment_type: PaymentHistoryType;
  course_title: string | null;
  amount: string;
  currency: string;
  provider: PaymentHistoryProvider;
  status: PaymentHistoryStatus;
  failure_reason: string | null;
  paid_at: string | null;
  created_at: string | null;
}

export interface PaymentHistoryResponse {
  data: PaymentHistoryItem[];
  pagination: {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
  };
  summary: {
    total: number;
    paid: number;
    pending: number;
    failed: number;
    paid_amounts: Array<{ currency: string; amount: string }>;
  };
}

export interface PaymentHistoryFilters {
  q: string;
  status: string;
  type: string;
  provider: string;
  from: string;
  to: string;
  page: number;
}
