import rawRules from "./tenant-copy-rules.json";

export const GEOMATICS_TENANT_SLUGS = new Set(["geo-top", "geotop"]);

/** Geo Top is a GIS / surveying platform for adult engineers, not a school. */
export function isGeomaticsTenant(slug?: string | null): boolean {
  return !!slug && GEOMATICS_TENANT_SLUGS.has(slug.trim().toLowerCase());
}

export function isGeomaticsTenantContext(context: unknown): boolean {
  if (!context || typeof context !== "object") return false;
  const value = context as Record<string, unknown>;
  const tenant = (value.tenant ?? value.activeTenant ?? value) as Record<string, unknown>;
  if (isGeomaticsTenant(typeof tenant.slug === "string" ? tenant.slug : null)) return true;
  if (isGeomaticsTenant(typeof tenant.subdomain === "string" ? tenant.subdomain : null)) return true;
  const domain = typeof tenant.domain === "string" ? tenant.domain.toLowerCase() : "";
  return domain.startsWith("geo-top.") || domain === "geo-top.teachify.tech";
}

type CopyRule = { from: string; to: string };

const rules: CopyRule[] = [...(rawRules as CopyRule[])].sort(
  (a, b) => b.from.length - a.from.length,
);

/**
 * Replaces school / kids wording ("الطلاب", "أولياء الأمور", "المعلمون" ...)
 * with professional GIS / surveying wording used by Geo Top engineers.
 * Longest matches run first so specific sentences stay intact.
 */
export function adaptGeomaticsText(text: string): string {
  if (!/[\u0600-\u06FF]/.test(text)) return text;
  let result = text;
  for (const { from, to } of rules) {
    if (result.includes(from)) result = result.split(from).join(to);
  }
  return result;
}

const SENSITIVE_KEYS = new Set([
  "password",
  "password_encrypted",
  "client_secret",
  "client_secret_encrypted",
  "api_key",
  "token",
  "secret",
  "email",
  "url",
  "href",
  "image",
  "logo",
  "favicon",
  "id",
  "reference",
  "slug",
  "domain",
  "subdomain",
  "created_at",
  "updated_at",
]);

/** Adapts every user-facing string inside a tenant context / settings object. */
export function adaptGeomaticsCopyDeep<T>(value: T, key?: string): T {
  if (key && SENSITIVE_KEYS.has(key.toLowerCase())) return value;
  if (typeof value === "string") return adaptGeomaticsText(value) as T;
  if (Array.isArray(value)) return value.map((item) => adaptGeomaticsCopyDeep(item)) as T;
  if (value && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      result[k] = adaptGeomaticsCopyDeep(v, k);
    }
    return result as T;
  }
  return value;
}
