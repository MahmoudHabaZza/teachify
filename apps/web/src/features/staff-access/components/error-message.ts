export function getStaffErrorMessage(error: unknown, fallback: string): string {
  if (!error || typeof error !== "object") return fallback;

  const data = (error as {
    response?: {
      data?: {
        message?: unknown;
        errors?: Record<string, unknown>;
      };
    };
  }).response?.data;
  const validationMessage = Object.values(data?.errors ?? {})
    .flatMap((messages) => Array.isArray(messages) ? messages : [messages])
    .find((message): message is string => typeof message === "string");

  if (validationMessage) return validationMessage;
  if (typeof data?.message === "string") return data.message;
  return fallback;
}