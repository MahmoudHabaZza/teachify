/**
 * Detect the one upload failure that must NOT be retried against the same
 * session: an expired / garbage-collected backend upload session.
 *
 * Retrying a dead session burns the whole retry budget and leaves a 700 MB
 * upload stuck forever at the point where the session died. The backend marks
 * this case with 410 + `code: UPLOAD_SESSION_GONE` + a response header. A purged
 * session is surfaced by Laravel as a plain 404, so that is included too.
 */

const GONE_HEADER = "X-Upload-Session-Error";

interface ApiErrorLike {
  status?: number;
  data?: unknown;
  headers?: { get?: (name: string) => string | null };
}

function asApiError(error: unknown): ApiErrorLike | null {
  if (typeof error !== "object" || error === null) return null;
  const candidate = error as { response?: ApiErrorLike; status?: number; data?: unknown };
  if (candidate.response && typeof candidate.response === "object") return candidate.response;
  return { status: candidate.status, data: candidate.data };
}

export function responseSaysSessionGone(body: unknown, header?: string | null): boolean {
  if (header?.toLowerCase() === "gone") return true;
  if (typeof body !== "string" || body.length === 0) return false;

  try {
    const parsed = JSON.parse(body) as {
      code?: string;
      errors?: Record<string, unknown>;
      message?: string;
    };
    if (parsed?.code === "UPLOAD_SESSION_GONE") return true;

    const messages = Object.values(parsed?.errors ?? {}).flat();
    return messages.some((message) =>
      /expired|gone|no longer available|no longer active/i.test(String(message)),
    );
  } catch {
    return /UPLOAD_SESSION_GONE|session has expired/i.test(body);
  }
}

export function isSessionGoneError(error: unknown): boolean {
  const apiError = asApiError(error);
  if (!apiError) return false;

  const status = apiError.status;
  if (status === 404 || status === 410) return true;
  if (status !== 422) return false;

  const header = apiError.headers?.get?.(GONE_HEADER);
  return responseSaysSessionGone(apiError.data, header);
}
