export const btn = (variant: 'primary' | 'ghost' | 'danger'): React.CSSProperties => ({
  padding: '6px 12px', borderRadius: 'var(--radius-md)', fontSize: 'var(--font-size-small)',
  fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap',
  border: variant === 'primary' ? 'none' : `1px solid ${variant === 'danger' ? 'var(--error)' : 'var(--border-subtle)'}`,
  background: variant === 'primary' ? 'linear-gradient(135deg, var(--coral-bright), var(--coral-dark))' : 'var(--bg-elevated)',
  color: variant === 'primary' ? 'var(--text-on-accent)' : variant === 'danger' ? 'var(--error)' : 'var(--text-primary)',
});
