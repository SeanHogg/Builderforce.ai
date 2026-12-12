import { createElement, type ComponentType } from 'react';
import { Chart3DBlock } from './Chart3DBlock';
import { ChartBlock } from './ChartBlock';
import { MermaidBlock } from './MermaidBlock';
import type { FenceProps, FenceRenderers } from './fenceTypes';
import type { DiagramLabels } from './labels';

export type { FenceProps, FenceRenderers } from './fenceTypes';

/** The three rich fences. Pass to `<Markdown fences>` / `<BrainTimeline fences>`. */
export const DIAGRAM_FENCES: FenceRenderers = {
  mermaid: MermaidBlock,
  chart: ChartBlock,
  chart3d: Chart3DBlock,
};

/** `fences` with the host's copy bound in, so `<Markdown>` renders each as `<Fence code />`. Memoize the result. */
export function withDiagramLabels(fences: FenceRenderers, labels: Partial<DiagramLabels>): FenceRenderers {
  const out: FenceRenderers = {};
  for (const [lang, Component] of Object.entries(fences)) {
    const Bound: ComponentType<FenceProps> = (props) => createElement(Component, { ...props, labels: { ...labels, ...props.labels } });
    Bound.displayName = `Fence(${lang})`;
    out[lang] = Bound;
  }
  return out;
}
