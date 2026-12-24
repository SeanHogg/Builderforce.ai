/**
 * One step card of the Finetune overview: number, title, live metric, body, then whichever
 * affordances the step carries — a destination CTA, an inline panel toggle (benchmark, export)
 * and the dataset files the Brain wrote. Each affordance is data on the step, so the card has
 * no per-step branches.
 */
import { useState, type CSSProperties, type ReactNode } from 'react';
import type { StudioProjectFile } from '../../types';
import type { FinetuneDestination } from './FinetuneStudioPanel';

export interface PipelineStep {
  n: number;
  title: string;
  body: string;
  metric: string;
  cta?: { label: string; tab: FinetuneDestination };
  /** An inline panel opened in place (the on-device benchmark, the export). */
  inline?: { openLabel: string; closeLabel: string; render: () => ReactNode };
  /** Dataset-like project files to open from this step. */
  files?: StudioProjectFile[];
}

const actionStyle: CSSProperties = {
  fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: '0.78rem',
  background: 'var(--bg-elevated)', color: 'var(--text-primary)',
  border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)',
  padding: '5px 12px', cursor: 'pointer',
};

const fileName = (path: string) => path.split('/').pop() ?? path;

export function PipelineStepCard({ step, loading, onGoToTab, onOpenFile }: {
  step: PipelineStep;
  loading: boolean;
  onGoToTab?: (tab: FinetuneDestination) => void;
  onOpenFile?: (path: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-lg)', padding: '16px 18px', minWidth: 0 }}>
      <div
        aria-hidden="true"
        style={{
          flexShrink: 0, width: 32, height: 32, borderRadius: 'var(--radius-md)', background: 'var(--bg-elevated)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '0.9rem',
          color: 'var(--text-secondary)',
        }}
      >
        {step.n}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '0.95rem' }}>{step.title}</span>
          <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>{loading ? '…' : step.metric}</span>
        </div>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', lineHeight: 1.5, margin: '6px 0 10px' }}>{step.body}</p>

        {step.cta && onGoToTab && (
          <button type="button" onClick={() => onGoToTab(step.cta!.tab)} style={actionStyle}>
            {step.cta.label}
          </button>
        )}

        {step.inline && (
          <div style={{ marginTop: 4 }}>
            <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} style={actionStyle}>
              {open ? step.inline.closeLabel : step.inline.openLabel}
            </button>
            {open && <div style={{ marginTop: 12 }}>{step.inline.render()}</div>}
          </div>
        )}

        {step.files && step.files.length > 0 && (
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {step.files.map((f) => (
              <button
                key={f.path}
                type="button"
                onClick={() => onOpenFile?.(f.path)}
                disabled={!onOpenFile}
                title={f.path}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left', fontFamily: 'var(--font-mono)', fontSize: '0.74rem',
                  background: 'var(--bg-deep)', color: 'var(--text-primary)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)',
                  padding: '6px 10px', cursor: onOpenFile ? 'pointer' : 'default', width: '100%',
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{fileName(f.path)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
