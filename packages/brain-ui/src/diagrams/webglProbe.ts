let cached: boolean | null = null;

/**
 * Whether this browser can start WebGL. Probed ONCE per module (a probe is a real GPU context, and browsers cap how many
 * live at once), and the probe context is released straight away via `WEBGL_lose_context`. A failure is logged with its reason.
 */
export function webglAvailable(): boolean {
  if (cached !== null) return cached;
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') || canvas.getContext('webgl')) as WebGLRenderingContext | null;
    cached = !!gl;
    (gl as { getExtension?: (name: string) => { loseContext?: () => void } | null } | null)?.getExtension?.('WEBGL_lose_context')?.loseContext?.();
  } catch (error) {
    console.warn('[brain-ui] WebGL probe failed; showing the data as a table', error);
    cached = false;
  }
  return cached;
}

/** Forget the memoized probe (tests only). */
export function resetWebglProbe(): void {
  cached = null;
}
