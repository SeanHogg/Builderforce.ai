export function parseSentryNextCursor(link: string | null): string | null {
  if (!link) return null;
  for (const part of link.split(',')) {
    if (/rel="next"/.test(part) && /results="true"/.test(part)) {
      const m = part.match(/cursor="([^"]+)"/);
      if (m?.[1]) return m[1];
    }
  }
  return null;
}
