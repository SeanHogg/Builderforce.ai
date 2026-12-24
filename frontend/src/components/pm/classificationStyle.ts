export const classBtn = (active: boolean, color: string, padding = 10): React.CSSProperties => ({
  padding: `4px ${padding}px`, borderRadius: 'var(--radius-sm)', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer',
  border: `1px solid ${active ? color : 'var(--border-subtle)'}`,
  background: active ? color : 'transparent', color: active ? 'var(--text-on-accent)' : 'var(--text-secondary)',
});
