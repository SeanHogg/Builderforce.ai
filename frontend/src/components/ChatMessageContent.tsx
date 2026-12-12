import ReactMarkdown from 'react-markdown';
import { MARKDOWN_REHYPE_PLUGINS, MARKDOWN_REMARK_PLUGINS } from '@/lib/markdownPipeline';
import type { Components } from 'react-markdown';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { WEB_DIAGRAM_FENCES } from './DiagramFences';
import { downloadText } from '@/lib/download';
import { copyTextToClipboard } from '@/lib/useCopyToClipboard';
import { splitReasoningSegments } from '@builderforce/agent-loop';

/** Fences whose content is a file the user will want to keep, → its extension. */
const SAVEABLE_FENCE: Record<string, { ext: string; mime: string }> = {
  csv: { ext: 'csv', mime: 'text/csv' },
  json: { ext: 'json', mime: 'application/json' },
  markdown: { ext: 'md', mime: 'text/markdown' },
  md: { ext: 'md', mime: 'text/markdown' },
};

/** In-app link: same-origin absolute path (`/tasks`), not protocol-relative (`//host`). */
function isInternalHref(href: string | undefined): href is string {
  return !!href && href.startsWith('/') && !href.startsWith('//');
}

export interface ChatMessageContentProps {
  /** Message body (markdown). */
  content: string;
  /** When set, code blocks show an "Apply →" button that calls this with the code (IDE only). */
  onApplyCode?: (code: string) => void;
  /** When set, code blocks with a path-like language tag show "Create file" (IDE only). */
  onCreateFile?: (path: string, content: string) => void;
}

/** Language tag that looks like a file path (e.g. package.json, src/index.js). Used for "Create file" in IDE. */
function isFilePathLike(lang: string): boolean {
  const t = lang.trim().toLowerCase();
  if (!t) return false;
  if (t.includes('/')) return true;
  if (t.startsWith('.')) return true;
  const pathLike = /^[\w.-]+\.(json|js|ts|jsx|tsx|css|html|md|txt|yml|yaml|env|gitignore)$/i;
  return pathLike.test(t) || t === 'package.json' || t === 'readme.md';
}

/**
 * Shared chat message body: renders markdown with consistent styling for both
 * Brain Storm and IDE chat. Optional code-block actions (Apply / Create file) for IDE.
 */
export function ChatMessageContent({
  content,
  onApplyCode,
  onCreateFile,
}: ChatMessageContentProps) {
  const router = useRouter();
  const t = useTranslations('chatMessage');
  const segments = splitReasoningSegments(content);
  const components: Components = {
    code({ node, className, children, ...props }) {
      const raw = String(children ?? '');
      const isBlock = className != null || raw.endsWith('\n');
      if (isBlock) {
        const match = /language-([\w./-]+)/.exec(className ?? '');
        const lang = match ? match[1] : '';
        const code = raw.replace(/\n$/, '');
        // Render the rich fences (mermaid / chart / chart3d) as inline cards (benefits Brain/IDE chat too).
        const RichFence = WEB_DIAGRAM_FENCES[lang];
        if (RichFence && Object.prototype.hasOwnProperty.call(WEB_DIAGRAM_FENCES, lang)) {
          return <RichFence code={code} />;
        }
        const pathLike = isFilePathLike(lang);
        // A data fence (the CSV the Spreadsheet capability emits, JSON, markdown)
        // is a file the user wants to keep — offer it directly, no round-trip.
        const saveable = SAVEABLE_FENCE[lang.trim().toLowerCase()];
        return (
          <div style={{ position: 'relative', margin: '8px 0', borderRadius: 'var(--radius-md)', overflow: 'hidden', border: '1px solid var(--border-subtle)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--bg-deep)', padding: '4px 10px', flexWrap: 'wrap', gap: 6 }}>
              <span style={{ fontSize: 'var(--font-size-eyebrow)', color: 'var(--text-muted)', fontFamily: 'var(--font-display)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                {lang || 'text'}
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                {/* Fire-and-forget as before — this fence header has no confirmation state. */}
                <button
                  type="button"
                  onClick={() => { void copyTextToClipboard(code); }}
                  style={{ fontSize: 'var(--font-size-eyebrow)', color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer', padding: '2px 6px', borderRadius: 'var(--radius-sm)' }}
                >
                  {t('copy')}
                </button>
                {saveable && (
                  <button
                    type="button"
                    onClick={() => downloadText(code, `${pathLike ? lang.trim() : `data.${saveable.ext}`}`, saveable.mime)}
                    title={t('downloadAs', { ext: saveable.ext.toUpperCase() })}
                    style={{ fontSize: 'var(--font-size-eyebrow)', color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer', padding: '2px 6px', borderRadius: 'var(--radius-sm)' }}
                  >
                    {t('downloadAs', { ext: saveable.ext.toUpperCase() })}
                  </button>
                )}
                {onApplyCode && (
                  <button
                    type="button"
                    onClick={() => onApplyCode(code)}
                    style={{ fontSize: 'var(--font-size-eyebrow)', color: 'var(--coral-bright)', background: 'var(--surface-coral-soft)', border: '1px solid var(--border-accent)', cursor: 'pointer', padding: '2px 8px', borderRadius: 'var(--radius-sm)', fontFamily: 'var(--font-display)', fontWeight: 600 }}
                  >
                    {t('apply')}
                  </button>
                )}
                {onCreateFile && pathLike && (
                  <button
                    type="button"
                    onClick={() => onCreateFile(lang.trim(), code)}
                    style={{ fontSize: 'var(--font-size-eyebrow)', color: 'var(--coral-bright)', background: 'var(--surface-coral-soft)', border: '1px solid var(--border-accent)', cursor: 'pointer', padding: '2px 8px', borderRadius: 'var(--radius-sm)', fontFamily: 'var(--font-display)', fontWeight: 600 }}
                  >
                    {t('createFile')}
                  </button>
                )}
              </div>
            </div>
            <pre style={{ margin: 0, padding: '10px 12px', background: 'var(--bg-elevated)', overflowX: 'auto', fontSize: 'var(--font-size-small)', fontFamily: "'JetBrains Mono', 'Fira Code', monospace", color: 'var(--text-primary)', lineHeight: 1.6, whiteSpace: 'pre' }}>
              <code {...props}>{children}</code>
            </pre>
          </div>
        );
      }
      return (
        <code style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)', padding: '1px 5px', fontFamily: "'JetBrains Mono', monospace", fontSize: 'var(--font-size-small)', color: 'var(--coral-bright)' }} {...props}>
          {children}
        </code>
      );
    },
    p: ({ children }) => <p style={{ margin: '6px 0', lineHeight: 1.6, fontSize: 'var(--font-size-small)' }}>{children}</p>,
    ul: ({ children }) => <ul style={{ margin: '6px 0', paddingLeft: 20 }}>{children}</ul>,
    ol: ({ children }) => <ol style={{ margin: '6px 0', paddingLeft: 20 }}>{children}</ol>,
    li: ({ children }) => <li style={{ marginBottom: 2 }}>{children}</li>,
    strong: ({ children }) => <strong style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{children}</strong>,
    // Internal links (a path the model emits, e.g. "[the backlog](/projects/11)")
    // navigate CLIENT-SIDE via the router so the SPA — including the persistent
    // Brain drawer hosting this message — stays mounted. A hard `<a>` / new tab
    // would remount the app and silently close the Brain mid-conversation. Only
    // genuinely external links open in a new tab. [brain-stays-open-on-nav]
    a: ({ href, children }) =>
      isInternalHref(href) ? (
        <a
          href={href}
          onClick={(e) => {
            // Honour modifier-clicks (new tab/window) — only intercept a plain click.
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            router.push(href);
          }}
          style={{ color: 'var(--coral-bright)', textDecoration: 'none' }}
        >
          {children}
        </a>
      ) : (
        <a href={href} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--coral-bright)', textDecoration: 'none' }}>
          {children}
        </a>
      ),
    h1: ({ children }) => <h1 style={{ fontSize: 'var(--font-size-card-title)', fontWeight: 700, margin: '10px 0 6px', color: 'var(--text-primary)' }}>{children}</h1>,
    h2: ({ children }) => <h2 style={{ fontSize: 'var(--font-size-card-title)', fontWeight: 700, margin: '10px 0 4px', color: 'var(--text-primary)' }}>{children}</h2>,
    h3: ({ children }) => <h3 style={{ fontSize: 'var(--font-size-body)', fontWeight: 600, margin: '8px 0 4px', color: 'var(--text-primary)' }}>{children}</h3>,
  };

  return (
    <div style={{ wordBreak: 'break-word' }} className="chat-message-markdown">
      {segments.map((segment, index) => segment.kind === 'thought' ? (
        <details key={`${segment.kind}-${index}`} style={{ margin: '6px 0 10px', color: 'var(--text-muted)', fontSize: 'var(--font-size-small)' }}>
          <summary style={{ cursor: 'pointer', userSelect: 'none', fontStyle: 'italic' }}>{t('thought')}</summary>
          <div style={{ margin: '6px 0 0 12px', paddingLeft: 10, borderLeft: '2px solid var(--border-subtle)' }}>
            <ReactMarkdown remarkPlugins={MARKDOWN_REMARK_PLUGINS} rehypePlugins={MARKDOWN_REHYPE_PLUGINS} components={components}>{segment.content}</ReactMarkdown>
          </div>
        </details>
      ) : (
        <ReactMarkdown key={`${segment.kind}-${index}`} remarkPlugins={MARKDOWN_REMARK_PLUGINS} rehypePlugins={MARKDOWN_REHYPE_PLUGINS} components={components}>
          {segment.content}
        </ReactMarkdown>
      ))}
    </div>
  );
}
