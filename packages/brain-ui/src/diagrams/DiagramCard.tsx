import { useCallback, useState, type ReactNode } from 'react';
import { DEFAULT_DIAGRAM_LABELS, type DiagramLabels } from './labels';

/** Copy-to-clipboard with a short "Copied" confirmation. */
function useCopy(text: string): [boolean, () => void] {
  const [copied, setCopied] = useState(false);
  const copy = useCallback(() => {
    void navigator.clipboard?.writeText(text).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      },
      () => {},
    );
  }, [text]);
  return [copied, copy];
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
  const [copied, copy] = useCopy(code);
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
            {copied ? labels.copied : labels.copy}
          </button>
        </span>
      </figcaption>
      <div className="bf-diagram__body">{children}</div>
      {showSource && <SourceBlock code={code} />}
    </figure>
  );
}
