import { useCallback, useState, type ReactNode } from 'react';
import { DEFAULT_DIAGRAM_LABELS, type DiagramLabels } from './labels';

type CopyState = 'idle' | 'copied' | 'failed';

/** Copy-to-clipboard with a short "Copied" (or "Copy failed") confirmation; a failure is logged, never swallowed. */
function useCopy(text: string): [CopyState, () => void] {
  const [state, setState] = useState<CopyState>('idle');
  const flash = useCallback((next: CopyState) => {
    setState(next);
    setTimeout(() => setState('idle'), 1500);
  }, []);
  const copy = useCallback(() => {
    const clipboard = navigator.clipboard;
    if (!clipboard) {
      console.warn('[brain-ui] diagram copy failed: the clipboard is unavailable');
      flash('failed');
      return;
    }
    void clipboard.writeText(text).then(
      () => flash('copied'),
      (error: unknown) => {
        console.warn('[brain-ui] diagram copy failed', error);
        flash('failed');
      },
    );
  }, [text, flash]);
  return [state, copy];
}

/** The raw source as a normal code block (same classes as `<Markdown>`'s own). */
export function SourceBlock({ code }: { code: string }) {
  return (
    <div className="bf-md__code">
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

/**
 * A block that could not be drawn: the one-line reason, then the raw source in a normal code
 * block — never a blank card.
 */
export function FenceFallback({ code, error, labels = DEFAULT_DIAGRAM_LABELS }: { code: string; error: string; labels?: DiagramLabels }) {
  return (
    <div className="bf-diagram bf-diagram--failed" role="group">
      <div className="bf-diagram__error" role="alert">
        {labels.renderFailed}: {error}
      </div>
      <SourceBlock code={code} />
    </div>
  );
}

/**
 * The card every rich fence draws inside: a header (title + kind) with "Show source" and Copy,
 * the drawing, and — on request — the source it came from.
 */
export function DiagramCard({
  kind,
  title,
  code,
  labels,
  children,
}: {
  kind: string;
  title?: string;
  code: string;
  labels: DiagramLabels;
  children: ReactNode;
}) {
  const [showSource, setShowSource] = useState(false);
  const [copyState, copy] = useCopy(code);
  return (
    <figure className="bf-diagram">
      <figcaption className="bf-diagram__head">
        <span className="bf-diagram__title">{title ?? kind}</span>
        <span className="bf-diagram__kind">{kind}</span>
        <span className="bf-diagram__actions">
          <button type="button" className="bf-md__code-btn" aria-expanded={showSource} onClick={() => setShowSource((v) => !v)}>
            {showSource ? labels.hideSource : labels.showSource}
          </button>
          <button type="button" className="bf-md__code-btn" onClick={copy}>
            {copyState === 'copied' ? labels.copied : copyState === 'failed' ? labels.copyFailed : labels.copy}
          </button>
        </span>
      </figcaption>
      <div className="bf-diagram__body">{children}</div>
      {showSource && <SourceBlock code={code} />}
    </figure>
  );
}
