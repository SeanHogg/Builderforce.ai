import { useEffect, useId, useMemo, useState } from 'react';
import { DiagramCard, FenceFallback } from './DiagramCard';
import { useHostTheme } from './hostTheme';
import { resolveDiagramLabels, type DiagramLabels } from './labels';
import { loadMermaid as defaultLoadMermaid, type LoadMermaid } from './loaders';

/**
 * A `mermaid` fence. Mermaid is loaded lazily (client-only, in an effect) so it never runs during SSR
 * and never ships with the chat; `securityLevel: 'strict'`; the palette follows the host theme and the
 * diagram re-renders when it changes. LLM-authored Mermaid often has syntax errors, so a failure shows
 * the reason and the raw source instead of throwing or blanking.
 *
 * (A host that builds for a server — the Next web app — must reach this through a `ssr:false` dynamic
 * wrapper; see `frontend/src/components/MermaidDiagram.tsx`.)
 */
export function MermaidBlock({ code, labels, loadMermaid = defaultLoadMermaid }: { code: string; labels?: Partial<DiagramLabels>; loadMermaid?: LoadMermaid }) {
  const lab = useMemo(() => resolveDiagramLabels(labels), [labels]);
  const reactId = useId();
  const theme = useHostTheme();
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const id = `mermaid-${reactId.replace(/[^a-zA-Z0-9]/g, '')}`;
    (async () => {
      try {
        const mermaid = await loadMermaid();
        mermaid.initialize({ startOnLoad: false, theme: theme === 'dark' ? 'dark' : 'default', securityLevel: 'strict' });
        const { svg: out } = await mermaid.render(id, code);
        if (!cancelled) {
          setSvg(out);
          setError(null);
        }
      } catch (e) {
        // Mermaid leaves its error graphic in <body> under `d<id>` when a render throws.
        if (typeof document !== 'undefined') document.getElementById(`d${id}`)?.remove();
        if (!cancelled) setError((e instanceof Error ? e.message : String(e)).split('\n')[0] || lab.invalidDiagram);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code, reactId, theme, loadMermaid]);

  if (error !== null) return <FenceFallback code={code} error={error} labels={lab} />;
  return (
    <DiagramCard kind={lab.kindDiagram} code={code} labels={lab}>
      <div
        className="mermaid-diagram bf-diagram__mermaid"
        dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
      >
        {svg ? undefined : <span className="bf-diagram__loading">{lab.rendering}</span>}
      </div>
    </DiagramCard>
  );
}
