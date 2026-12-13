/**
 * The edit and diff modes' Monaco backends. Both take the loader from the host (`useMonaco`), show the surface's own
 * loading and failure states, and own the editor options in ONE place (the web IDE's and the change viewer's used to
 * differ by copy-paste).
 */

import type { ReactNode } from 'react';
import type { CodeSurfaceLabels } from '../labels';
import { useMonaco, type MonacoLoader } from './useMonaco';

const MONO = "'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace";

const EDIT_OPTIONS = {
    fontSize: 14, minimap: { enabled: true }, scrollBeyondLastLine: false, automaticLayout: true, tabSize: 2,
    wordWrap: 'on', lineNumbers: 'on', renderWhitespace: 'selection', fontFamily: MONO,
} as const;

const DIFF_OPTIONS = {
    readOnly: true, fontSize: 13, minimap: { enabled: false }, scrollBeyondLastLine: false, automaticLayout: true,
    wordWrap: 'on', fontFamily: MONO,
} as const;

/** What Monaco hands `onMount` (the editor and the monaco namespace); the host narrows both with the library's own types. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the library's types, which this package does not import
export type MountHandler = (editor: any, monaco: any) => void;

function Status({ children, role }: { children: ReactNode; role?: 'status' | 'alert' }) {
    return <div role={role} style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, flexWrap: 'wrap', padding: 16, textAlign: 'center', color: 'var(--text-muted, currentColor)', fontSize: 13 }}>{children}</div>;
}

interface Common { load: MonacoLoader; labels: CodeSurfaceLabels; language?: string | undefined; theme?: string | undefined; height?: string | number | undefined }

export interface MonacoEditProps extends Common {
    /** The Monaco model path: one model per URI globally, so a host namespaces it per project. Also the remount key (one editor, one model, per file). */
    modelPath: string;
    text: string;
    onChange: (value: string) => void;
    onMount?: MountHandler | undefined;
}

export function MonacoEdit({ load, labels, language, theme = 'vs-dark', height = '100%', modelPath, text, onChange, onMount }: MonacoEditProps) {
    const monaco = useMonaco(load);
    if (monaco.state === 'loading') return <Status role="status">{labels.loading}</Status>;
    if (monaco.state === 'failed') return <Status role="alert">{labels.loadFailed}<button type="button" onClick={monaco.retry}>{labels.retry}</button></Status>;
    const Editor = monaco.module.default;
    // Remount per file: when BOTH `path` and `value` change on a switch the value can land on the OLD model before `path`
    // swaps it, clobbering the previous file. A per-path key gives each file its own instance and single model.
    return <Editor key={modelPath} height={height} path={modelPath} language={language} value={text} theme={theme} onChange={(value: string | undefined) => onChange(value ?? '')} onMount={onMount} options={EDIT_OPTIONS} />;
}

export interface MonacoDiffProps extends Common {
    before: string | null;
    after: string | null;
    /** Side by side when both sides exist and this is not `unified`. */
    unified?: boolean | undefined;
}

export function MonacoDiff({ load, labels, language, theme = 'vs-dark', height = '100%', before, after, unified = false }: MonacoDiffProps) {
    const monaco = useMonaco(load);
    if (monaco.state === 'loading') return <Status role="status">{labels.loading}</Status>;
    if (monaco.state === 'failed') return <Status role="alert">{labels.loadFailed}<button type="button" onClick={monaco.retry}>{labels.retry}</button></Status>;
    const Diff = monaco.module.DiffEditor;
    return <Diff height={height} language={language} original={before ?? ''} modified={after ?? ''} theme={theme} options={{ ...DIFF_OPTIONS, renderSideBySide: !unified && before != null && after != null }} />;
}
