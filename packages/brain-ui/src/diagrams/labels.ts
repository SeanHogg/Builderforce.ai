/**
 * The diagram cards' copy. English defaults live here; a host passes translations (the web app
 * through next-intl, the VS Code webview from its l10n bundle) — the same contract as
 * `MarkdownLabels`.
 */
export interface DiagramLabels {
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

export const DEFAULT_DIAGRAM_LABELS: DiagramLabels = {
  showSource: 'Show source',
  hideSource: 'Hide source',
  copy: 'Copy',
  copied: 'Copied',
  copyFailed: 'Copy failed',
  rendering: 'Rendering diagram…',
  kindDiagram: 'Diagram',
  kindChart: 'Chart',
  kindChart3d: '3D chart',
  dragToRotate: 'Drag to rotate',
  noWebgl: '3D view is unavailable here — showing the data as a table.',
  renderFailed: 'Could not draw this block',
  invalidDiagram: 'Invalid diagram',
};

/** Fill every label from `lookup(field)`, falling back to the English default. */
export function diagramLabelsFrom(lookup: (field: keyof DiagramLabels) => string | undefined): DiagramLabels {
  const out = { ...DEFAULT_DIAGRAM_LABELS };
  for (const field of Object.keys(out) as Array<keyof DiagramLabels>) {
    const value = lookup(field);
    if (value) out[field] = value;
  }
  return out;
}

export function resolveDiagramLabels(overrides?: Partial<DiagramLabels>): DiagramLabels {
  return overrides ? { ...DEFAULT_DIAGRAM_LABELS, ...overrides } : DEFAULT_DIAGRAM_LABELS;
}
