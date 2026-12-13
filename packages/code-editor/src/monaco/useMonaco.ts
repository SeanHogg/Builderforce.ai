/**
 * Monaco, loaded lazily through the loader the HOST hands in. The package imports no Monaco: the web app's loader
 * (`bundledMonaco`) points `@monaco-editor/react` at its own bundle (CSP: no CDN) and keeps its workers, and the VS Code
 * webview hands none, so its main chunk carries no editor. The module arrives in a separate chunk on first use.
 */

import { useCallback, useEffect, useState, type ComponentType } from 'react';

/**
 * The part of `@monaco-editor/react` the surface uses: `default` is its `Editor`, `DiffEditor` its diff. Props are the
 * library's own and are not re-declared here (a host that passes none of Monaco's options gets the surface's).
 */
export interface MonacoReactModule {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the library's props, which this package does not import
    default: ComponentType<any>;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the library's props, which this package does not import
    DiffEditor: ComponentType<any>;
}

export type MonacoLoader = () => Promise<MonacoReactModule>;

export type MonacoState = { state: 'loading' } | { state: 'ready'; module: MonacoReactModule } | { state: 'failed' };

/** Loads Monaco once per mount; a failure is REPORTED (console) and shown, and `retry` loads again (a failed chunk must not stick). */
export function useMonaco(load: MonacoLoader): MonacoState & { retry(): void } {
    const [attempt, setAttempt] = useState(0);
    const [loaded, setLoaded] = useState<MonacoState>({ state: 'loading' });
    useEffect(() => {
        let live = true;
        setLoaded({ state: 'loading' });
        load().then(
            (module) => { if (live) setLoaded({ state: 'ready', module }); },
            (error: unknown) => { console.error('code-editor: the editor could not be loaded', error); if (live) setLoaded({ state: 'failed' }); },
        );
        return () => { live = false; };
    }, [load, attempt]);
    const retry = useCallback(() => setAttempt((n) => n + 1), []);
    return { ...loaded, retry };
}
