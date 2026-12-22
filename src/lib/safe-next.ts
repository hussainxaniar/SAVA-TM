/**
 * Sanitises a post-sign-in `next` target: same-origin absolute paths only, so a crafted
 * link can't bounce users to another site. Anything else falls back to "/".
 */
export function safeNext(next: string | null | undefined): string {
  // Browsers drop tabs and newlines and read "\\" as "/", so either could turn a path into another host.
  if (!next || !next.startsWith("/") || next.startsWith("//") || /[\u0000-\u001f\u007f\\]/.test(next)) return "/";
  return next;
}
