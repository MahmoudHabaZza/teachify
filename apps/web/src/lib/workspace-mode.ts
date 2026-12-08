/** Shared workspace shell needs to know which auth context owns the current route. */
export function isInstructorWorkspacePath(pathname: string | null | undefined): boolean {
  return typeof pathname === "string" && pathname.startsWith("/instructor");
}
