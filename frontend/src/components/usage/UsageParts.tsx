import type { CSSProperties, ReactNode } from 'react';

/**
 * The building blocks every usage surface repeats — the LLM usage panel and the agent-host usage
 * panel each hand-wrote the same card, the same row and the same label-over-figure tile. Theme
 * tokens only, so both themes work; every row wraps or ellipsises, so they hold at 360px.
 */

/** The bordered surface every usage block sits on. */
export const usageCardStyle: CSSProperties = {
  background: 'var(--bg-base)',
  border: '1px solid var(--border-subtle)',
  borderRadius: 'var(--radius-lg)',
  padding: 16,
};

const rowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  padding: '8px 10px',
  borderRadius: 'var(--radius-md)',
  background: 'var(--bg-elevated)',
};

const titleStyle: CSSProperties = { fontWeight: 600, fontSize: 14 };

/** A usage block: a title (with an optional right-hand aside) over its content. */
export function UsageCard({ title, aside, children }: { title: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <div style={usageCardStyle}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginBottom: 12 }}>
        <div style={titleStyle}>{title}</div>
        {aside != null && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{aside}</div>}
      </div>
      {children}
    </div>
  );
}

/** A vertical list of {@link UsageRow}s. */
export function UsageRows({ children }: { children: ReactNode }) {
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>{children}</div>;
}

/** One row: a flexible label followed by its figures. */
export function UsageRow({ children, gap = 12, style }: { children: ReactNode; gap?: number; style?: CSSProperties }) {
  return <div style={{ ...rowStyle, gap, ...style }}>{children}</div>;
}

/** The row label — takes the free width, ellipsises rather than wrapping. */
export function UsageLabel({ children, mono = false }: { children: ReactNode; mono?: boolean }) {
  return (
    <span style={{
      flex: 1, minWidth: 0, fontSize: 12, fontWeight: 600, color: 'var(--text-primary)',
      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      ...(mono ? { fontFamily: 'var(--font-mono)' } : {}),
    }}>
      {children}
    </span>
  );
}

/** A small right-hand figure; `color` emphasises it, otherwise it is muted. */
export function UsageFigure({ children, color, minWidth }: { children: ReactNode; color?: string; minWidth?: number }) {
  return (
    <span style={{
      fontSize: 11, flexShrink: 0,
      ...(color ? { fontWeight: 600, color } : { color: 'var(--text-muted)' }),
      ...(minWidth ? { minWidth, textAlign: 'right' as const } : {}),
    }}>
      {children}
    </span>
  );
}

/** A label over a big figure — the totals tile. `size` is the figure's font size. */
export function UsageStat({ label, value, color, size = 22, labelSize = 11 }: {
  label: ReactNode; value: ReactNode; color: string; size?: number; labelSize?: number;
}) {
  return (
    <div>
      <div style={{ fontSize: labelSize, color: 'var(--text-muted)', marginBottom: labelSize === 11 ? 4 : 0 }}>{label}</div>
      <div style={{ fontSize: size, fontWeight: 700, color }}>{value}</div>
    </div>
  );
}
