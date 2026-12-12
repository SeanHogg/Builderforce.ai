import type { ComponentType } from 'react';
import type { DiagramLabels } from './labels';

/** What every fence renderer receives: the fence body, and (optionally) its copy. */
export interface FenceProps {
  code: string;
  labels?: Partial<DiagramLabels>;
}

/**
 * Fence language → the component that draws it. `<Markdown fences>` consults it for a fenced block
 * whose language is a key; every other block is the normal code block. Type-only on purpose: the
 * main entry names this shape without ever importing a renderer (and so never mermaid or three).
 */
export type FenceRenderers = Record<string, ComponentType<FenceProps>>;
