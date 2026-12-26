/**
 * Builds a channel's `looksLikeId` check: true when the trimmed text matches any of the
 * channel's id patterns, false for blank text.
 */
export function createTargetIdMatcher(patterns: readonly RegExp[]): (raw: string) => boolean {
  return (raw) => {
    const trimmed = raw.trim();
    return trimmed !== "" && patterns.some((pattern) => pattern.test(trimmed));
  };
}
