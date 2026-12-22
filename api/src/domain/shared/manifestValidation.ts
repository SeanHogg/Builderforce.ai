/** Keep parser-specific diagnostics while normalizing unexpected validation failures. */
export function validateManifest<T>(
  raw: unknown,
  parse: (raw: unknown) => T,
  Issue: abstract new (...args: never[]) => { errors: string[] },
  fallback: string,
): { ok: true; manifest: T } | { ok: false; errors: string[] } {
  try {
    return { ok: true, manifest: parse(raw) };
  } catch (e) {
    if (e instanceof Issue) return { ok: false, errors: e.errors };
    return { ok: false, errors: [e instanceof Error ? e.message : fallback] };
  }
}
