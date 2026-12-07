import type { HTMLAttributes, ReactNode } from 'react';
import ComparePricing from '@/components/comparePricing/ComparePricing';
import { parsePriceTable } from '@/lib/comparePricing/parsePriceTable';
import BlogFigure, { parseFigure } from './BlogFigure';

/**
 * The fenced-block vocabulary of a blog post: a fence language that renders a
 * component from DATA, never markup (the shared markdown pipeline has no
 * `rehype-raw` on purpose, so a post cannot embed HTML and does not need to).
 *
 * A new block is one entry here: a parser that returns the node, or `null` for
 * a malformed body so the post shows its source rather than a hole.
 *
 * - `bf-figure`: a drawn figure (`figures/`).
 * - `bf-price-table`: the live price comparison, `{"arena": …}` and/or
 *   `{"competitor": …}` (one vendor or a list), so a post never types a price
 *   and never goes stale.
 */
const FENCED_BLOCKS: Record<string, (source: string) => ReactNode | null> = {
  'bf-figure': (source) => {
    const spec = parseFigure(source);
    return spec ? <BlogFigure spec={spec} /> : null;
  },
  'bf-price-table': (source) => {
    const spec = parsePriceTable(source);
    return spec ? <ComparePricing arena={spec.arena} competitor={spec.competitor} /> : null;
  },
};

/**
 * The node for a code block whose class names carry a fence language this
 * vocabulary knows (`language-bf-figure`), or `null` to render it as code.
 */
export function renderFencedBlock(classNames: readonly string[], source: string): ReactNode | null {
  for (const name of classNames) {
    const block = name.startsWith('language-') ? FENCED_BLOCKS[name.slice('language-'.length)] : undefined;
    if (block) return block(source);
  }
  return null;
}

type HastNode = { children?: Array<{ tagName?: string; properties?: { className?: unknown }; children?: Array<{ value?: string }> }> };

/**
 * `<pre>` override for the post's markdown: a fenced block in the vocabulary
 * becomes its component, anything else stays a code block.
 *
 * `pre` rather than `code` because a figure is a `<figure>` and a `<figure>`
 * inside a `<pre>` is invalid HTML — the browser reflows it out of the block
 * and the styling goes with it. The raw JSON is read off the hast node: by the
 * time react-markdown hands over `children`, the source is already React
 * elements.
 */
function FencedBlockPre({ node, children, ...rest }: { node?: unknown; children?: ReactNode } & HTMLAttributes<HTMLPreElement>) {
  const code = (node as HastNode | undefined)?.children?.find((child) => child.tagName === 'code');
  const classNames = Array.isArray(code?.properties?.className) ? (code.properties.className as string[]) : [];
  if (code) {
    const source = code.children?.map((child) => child.value ?? '').join('') ?? '';
    // A malformed block falls through to the code block rather than vanishing:
    // a typo in a post should show its source, not a hole in the article.
    const block = renderFencedBlock(classNames, source);
    if (block) return <>{block}</>;
  }
  return <pre {...rest}>{children}</pre>;
}

/** The `components` prop a post's `<ReactMarkdown>` takes. */
export const FENCED_BLOCK_COMPONENTS = { pre: FencedBlockPre };
