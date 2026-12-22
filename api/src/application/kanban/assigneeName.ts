export const displayName = (u: { displayName: string | null; username: string | null; email: string | null }, fallback: string): string =>
  u.displayName?.trim() || u.username?.trim() || u.email?.trim() || fallback;
