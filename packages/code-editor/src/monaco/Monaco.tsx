/**
 * The web IDE's editor and the change viewer's diff editor over `@monaco-editor/react`, options in ONE place. The package
 * imports no Monaco: the HOST hands in a loader (the web's `bundledMonaco`: its own bundle, no CDN), so the VS Code
 * webview, which mounts neither, carries no editor. A failed load is thrown to the host's boundary (`ChunkErrorBoundary`).
 */

import { useEffect, useState, type ComponentType, type ReactNode } from 'react';

/** The part of `@monaco-editor/react` used: `default` is its `Editor`, `DiffEditor` its diff. Props are the library's own. */
export interface MonacoReactModule {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the library's props, which this package does not import
    default: ComponentType<any>;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the library's props, which this package does not import
    DiffEditor: ComponentType<any>;
}

export type MonacoLoader = () => Promise<MonacoReactModule>;

/** What Monaco hands `onMount` (the editor and the monaco namespace); the host narrows both with the library's own types. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the library's types, which this package does not import
export type MountHandler = (editor: any, monaco: any) => void;

const MONO = "'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace";
const EDIT_OPTIONS = { fontSize: 14, minimap: { enabled: true }, scrollBeyondLastLine: false, automaticLayout: true, tabSize: 2, wordWrap: 'on', lineNumbers: 'on', renderWhitespace: 'selection', fontFamily: MONO } as const;
const DIFF_OPTIONS = { readOnly: true, fontSize: 13, minimap: { enabled: false }, scrollBeyondLastLine: false, automaticLayout: true, wordWrap: 'on', fontFamily: MONO } as const;

/** Loads Monaco once per mount and runs `render` with it; `loading` shows meanwhile. */
function Monaco({ load, loading, render }: { load: MonacoLoader; loading: ReactNode; render: (module: MonacoReactModule) => ReactNode }) {
    const [loaded, setLoaded] = useState<MonacoReactModule | Error | null>(null);
    useEffect(() => {
        let live = true;
        load().then((module) => { if (live) setLoaded(module); }, (error: unknown) => { if (live) setLoaded(error instanceof Error ? error : new Error(String(error))); });
        return () => { live = false; };
    }, [load]);
    if (loaded instanceof Error) throw loaded;
    return <>{loaded ? render(loaded) : loading}</>;
}

export interface MonacoEditProps {
    load: MonacoLoader;
    /** Shown while Monaco loads. */
    loading: ReactNode;
    /** The Monaco model path (one model per URI globally, so a host namespaces it per project); also the remount key. */
    path: string; text: string; onChange: (value: string) => void;
    onMount?: MountHandler | undefined;
    language?: string | undefined;
}

/** Remounts per file: when BOTH `path` and `value` change on a switch the value can land on the OLD model before `path` swaps it, clobbering the previous file's content. */
export function MonacoEdit({ load, loading, path, text, onChange, onMount, language }: MonacoEditProps) {
    return (
        <Monaco load={load} loading={loading} render={({ default: Editor }) => (
            <Editor key={path} height="100%" path={path} language={language} value={text} theme="vs-dark" onChange={(value: string | undefined) => onChange(value ?? '')} onMount={onMount} options={EDIT_OPTIONS} />
        )} />
    );
}

export interface MonacoDiffProps {
    load: MonacoLoader; loading: ReactNode;
    /** `null`: the file does not exist on that side (created / deleted): the other side is shown alone. */
    before: string | null; after: string | null;
    language?: string | undefined;
}

export function MonacoDiff({ load, loading, before, after, language }: MonacoDiffProps) {
    return (
        <Monaco load={load} loading={loading} render={({ DiffEditor }) => (
            <DiffEditor height="100%" language={language} original={before ?? ''} modified={after ?? ''} theme="vs-dark" options={{ ...DIFF_OPTIONS, renderSideBySide: before != null && after != null }} />
        )} />
    );
}
