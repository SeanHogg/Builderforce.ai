/**
 * THE code surface (AE-G060): one component for showing code, in three modes, on the web and in the VS Code webview.
 *
 *   - `read`: the light virtualized reader with decorations (symbol rails, lens lines, call badges, diff marks);
 *   - `edit`: Monaco, for the one editable file (the web IDE), loaded through the host's loader;
 *   - `diff`: Monaco's DiffEditor when the host hands a loader, else the light diff. Same rows, marks and tokens. A host
 *     that holds a patch's windows rather than two whole files (a run's `git diff`) hands `hunks` instead.
 *
 * It never imports Monaco, next/dynamic, next-intl or l10n: the host passes the loader and the labels, so the VS Code
 * webview's main chunk carries no editor and every host speaks in its own language.
 */

import { HunkView, type HunkViewHunk } from './light/HunkView';
import { LightDiff, type DiffView } from './light/LightDiff';
import type { CodeSurfaceLabels } from './labels';
import { MonacoDiff, MonacoEdit, type MountHandler } from './monaco/MonacoSurfaces';
import type { MonacoLoader } from './monaco/useMonaco';
import { ReadSurface } from './read/ReadSurface';
import type { ReadSurfaceProps } from './read/types';
import type { CodeTones, CodeTypeface } from './tones';

export interface ReadModeProps extends ReadSurfaceProps { mode: 'read' }

export interface EditModeProps {
    mode: 'edit';
    /** The Monaco model path (host-namespaced). */
    path: string;
    text: string;
    onChange: (value: string) => void;
    onMount?: MountHandler | undefined;
    language?: string | undefined;
    loadMonaco: MonacoLoader;
    labels: CodeSurfaceLabels;
    height?: string | number | undefined;
}

export interface DiffModeProps {
    mode: 'diff';
    /** The file's path, for its language. */
    path?: string | undefined;
    /** `null`: the file does not exist on that side (created / deleted). */
    before: string | null;
    after: string | null;
    language?: string | undefined;
    /** Given: Monaco's DiffEditor. Absent (a host without Monaco): the light diff. */
    loadMonaco?: MonacoLoader | undefined;
    labels?: CodeSurfaceLabels | undefined;
    view?: DiffView | undefined;
    height?: string | number | undefined;
    tones?: CodeTones | undefined;
    typeface?: CodeTypeface | undefined;
}

/** A diff given as a patch's windows (`@@` hunks), not two whole files. */
export interface DiffHunksProps {
    mode: 'diff';
    hunks: readonly HunkViewHunk[];
    lineNumbers?: boolean | undefined;
    tones?: CodeTones | undefined;
    typeface?: CodeTypeface | undefined;
}

export type CodeSurfaceProps = ReadModeProps | EditModeProps | DiffModeProps | DiffHunksProps;

export function CodeSurface(props: CodeSurfaceProps) {
    if (props.mode === 'read') {
        const { mode: _mode, ...read } = props;
        return <ReadSurface {...read} />;
    }
    if (props.mode === 'edit') {
        const { loadMonaco, path, text, onChange, onMount, language, labels, height } = props;
        return <MonacoEdit load={loadMonaco} labels={labels} modelPath={path} text={text} onChange={onChange} onMount={onMount} language={language} height={height} />;
    }
    if ('hunks' in props) return <HunkView hunks={props.hunks} lineNumbers={props.lineNumbers} tones={props.tones} typeface={props.typeface} />;
    const { loadMonaco, labels, before, after, language, view, height, tones, typeface } = props;
    if (loadMonaco && labels) return <MonacoDiff load={loadMonaco} labels={labels} before={before} after={after} language={language} unified={view === 'unified'} height={height} />;
    return <LightDiff before={before} after={after} view={view} tones={tones} typeface={typeface} />;
}
