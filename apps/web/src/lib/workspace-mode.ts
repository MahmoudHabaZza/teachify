/** Route-based workspace detection for layouts that render on the server and client. */
export function isInstructorWorkspacePath(pathname: string | null | undefined): boolean {
  return pathname?.startsWith("/instructor/") === true;
}
