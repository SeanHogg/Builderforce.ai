import { F as FenceRenderers, D as DiagramLabels } from './fenceTypes-wmDMLkis.cjs';
export { a as DEFAULT_DIAGRAM_LABELS, b as FenceProps, d as diagramLabelsFrom } from './fenceTypes-wmDMLkis.cjs';
import * as react from 'react';
import * as three from 'three';
export { CHART3D_TYPES, CHART_FENCE_GUIDE, CHART_TYPES, Chart3dSpec, Chart3dType, ChartSeries, ChartSpec, ChartType, MAX_CHART_POINTS, SpecParse, parseChart3dSpec, parseChartSpec } from './chartSpec.js';

/** The three rich fences. Pass to `<Markdown fences>` / `<BrainTimeline fences>`. */
declare const DIAGRAM_FENCES: FenceRenderers;
/** `fences` with the host's copy bound in, so `<Markdown>` renders each as `<Fence code />`. Memoize the result. */
declare function withDiagramLabels(fences: FenceRenderers, labels: Partial<DiagramLabels>): FenceRenderers;

/**
 * The ONLY two places a heavy dependency is named. Each is a lazy `import()` — the library is
 * fetched when a reply actually carries a block that needs it, never with the chat — and each is
 * injectable (`loadMermaid` / `loadThree` props) so a test drives the failure and success paths
 * without the real library.
 */
/** The slice of mermaid's API the card uses. */
interface MermaidApi {
    initialize(config: {
        startOnLoad: boolean;
        theme: string;
        securityLevel: 'strict';
    }): void;
    render(id: string, source: string): Promise<{
        svg: string;
    }>;
}
type LoadMermaid = () => Promise<MermaidApi>;
type ThreeModule = typeof three;
type LoadThree = () => Promise<ThreeModule>;

/**
 * A `mermaid` fence. Mermaid is loaded lazily (client-only, in an effect) so it never runs during SSR
 * and never ships with the chat; `securityLevel: 'strict'`; the palette follows the host theme and the
 * diagram re-renders when it changes. LLM-authored Mermaid often has syntax errors, so a failure shows
 * the reason and the raw source instead of throwing or blanking.
 *
 * (A host that builds for a server — the Next web app — must reach this through a `ssr:false` dynamic
 * wrapper; see `frontend/src/components/MermaidDiagram.tsx`.)
 */
declare function MermaidBlock({ code, labels, loadMermaid }: {
    code: string;
    labels?: Partial<DiagramLabels>;
    loadMermaid?: LoadMermaid;
}): react.JSX.Element;

/** A `chart` fence: a 2D chart drawn as plain SVG, sized to its container. */
declare function ChartBlock({ code, labels }: {
    code: string;
    labels?: Partial<DiagramLabels>;
}): react.JSX.Element;

/**
 * A `chart3d` fence: a WebGL scene drawn with three.js (loaded lazily, in an effect), rotated by a
 * pointer drag (or the arrow keys). It renders on demand — never an animation loop and never an
 * auto-spin, so `prefers-reduced-motion` needs nothing further. Without WebGL it shows the data as a
 * table; on a parse or render failure it shows the reason and the source.
 */
declare function Chart3DBlock({ code, labels, loadThree }: {
    code: string;
    labels?: Partial<DiagramLabels>;
    loadThree?: LoadThree;
}): react.JSX.Element;

export { Chart3DBlock, ChartBlock, DIAGRAM_FENCES, DiagramLabels, FenceRenderers, MermaidBlock, withDiagramLabels };
