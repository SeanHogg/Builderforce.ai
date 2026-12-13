import { ComponentType } from 'react';

/**
 * The diagram cards' copy. English defaults live here; a host passes translations (the web app
 * through next-intl, the VS Code webview from its l10n bundle) — the same contract as
 * `MarkdownLabels`.
 */
interface DiagramLabels {
    showSource: string;
    hideSource: string;
    copy: string;
    copied: string;
    /** Shown on the Copy button when the clipboard refused the write. */
    copyFailed: string;
    /** Shown while Mermaid / three.js load. */
    rendering: string;
    /** The card header's kind chip. */
    kindDiagram: string;
    kindChart: string;
    kindChart3d: string;
    /** Hint under a 3D chart. */
    dragToRotate: string;
    /** Shown above the data table that replaces a 3D chart when WebGL is unavailable. */
    noWebgl: string;
    /** Prefix of the one-line reason a block could not be drawn: `${renderFailed}: ${reason}`. */
    renderFailed: string;
    /** The reason shown when Mermaid rejects a diagram without saying why. */
    invalidDiagram: string;
}
declare const DEFAULT_DIAGRAM_LABELS: DiagramLabels;
/** Fill every label from `lookup(field)`, falling back to the English default. */
declare function diagramLabelsFrom(lookup: (field: keyof DiagramLabels) => string | undefined): DiagramLabels;

/** What every fence renderer receives: the fence body, and (optionally) its copy. */
interface FenceProps {
    code: string;
    labels?: Partial<DiagramLabels>;
}
/**
 * Fence language → the component that draws it. `<Markdown fences>` consults it for a fenced block
 * whose language is a key; every other block is the normal code block. Type-only on purpose: the
 * main entry names this shape without ever importing a renderer (and so never mermaid or three).
 */
type FenceRenderers = Record<string, ComponentType<FenceProps>>;

export { type DiagramLabels as D, type FenceRenderers as F, DEFAULT_DIAGRAM_LABELS as a, type FenceProps as b, diagramLabelsFrom as d };
