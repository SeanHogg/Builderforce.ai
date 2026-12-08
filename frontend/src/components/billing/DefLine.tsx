/**
 * One label/value line of a `<dl>` on the API wallet surfaces (the balance card and the monthly
 * statement). `strong` emphasises the figure; `ruled` underlines the line, as a statement does.
 */
export function DefLine({ label, value, strong, ruled }: { label: string; value: string; strong?: boolean; ruled?: boolean }) {
  return (
    <div style={{
      display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 'var(--font-size-body)',
      ...(ruled ? { borderBottom: '1px solid var(--border-subtle)', paddingBottom: 6 } : {}),
    }}>
      <dt style={{ color: 'var(--text-muted)' }}>{label}</dt>
      <dd style={{ margin: 0, color: 'var(--text-primary)', fontWeight: strong ? 700 : 400 }}>{value}</dd>
    </div>
  );
}
