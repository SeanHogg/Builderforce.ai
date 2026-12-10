/**
 * Monaco from the app's own bundle, never from a CDN.
 *
 * `@monaco-editor/react` loads Monaco from cdn.jsdelivr.net unless its loader is
 * handed an instance. The site's CSP (`script-src` in next.config.js) does not
 * admit that origin, so the CDN script is blocked and every editor stayed on the
 * package's "Loading..." placeholder. `y-monaco` already bundles `monaco-editor`,
 * so this hands the loader that same instance: one Monaco on the page (the Yjs
 * binding and the editor share models), served from 'self' and from the
 * same-origin worker chunks below (`worker-src 'self' blob:`).
 *
 * Every Monaco surface imports `@monaco-editor/react` through
 * {@link loadMonacoReact}, so the loader is configured before it first runs.
 */

type MonacoReact = typeof import('@monaco-editor/react');

let configured: Promise<MonacoReact> | null = null;

/** The language workers Monaco asks for by label; everything else uses the base editor worker. */
function createWorker(label: string): Worker {
  switch (label) {
    case 'json':
      return new Worker(new URL('monaco-editor/esm/vs/language/json/json.worker.js', import.meta.url), { type: 'module' });
    case 'css':
    case 'scss':
    case 'less':
      return new Worker(new URL('monaco-editor/esm/vs/language/css/css.worker.js', import.meta.url), { type: 'module' });
    case 'html':
    case 'handlebars':
    case 'razor':
      return new Worker(new URL('monaco-editor/esm/vs/language/html/html.worker.js', import.meta.url), { type: 'module' });
    case 'typescript':
    case 'javascript':
      return new Worker(new URL('monaco-editor/esm/vs/language/typescript/ts.worker.js', import.meta.url), { type: 'module' });
    default:
      return new Worker(new URL('monaco-editor/esm/vs/editor/editor.worker.js', import.meta.url), { type: 'module' });
  }
}

/** `@monaco-editor/react`, with its loader pointed at the bundled Monaco. Idempotent. */
export function loadMonacoReact(): Promise<MonacoReact> {
  configured ??= (async () => {
    (globalThis as { MonacoEnvironment?: unknown }).MonacoEnvironment = {
      getWorker: (_workerId: string, label: string) => createWorker(label),
    };
    const [react, monaco] = await Promise.all([import('@monaco-editor/react'), import('monaco-editor')]);
    react.loader.config({ monaco });
    return react;
  })();
  // A failed chunk load must not stick: the next mount retries (ChunkErrorBoundary offers it).
  configured.catch(() => { configured = null; });
  return configured;
}
