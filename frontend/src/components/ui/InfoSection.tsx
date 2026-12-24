export const card: React.CSSProperties = {
  background: 'var(--bg-base)',
  border: '1px solid var(--border-subtle)',
  borderRadius: 'var(--radius-lg)',
  padding: 20,
};

export const label: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 700,
  color: 'var(--text-secondary)',
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
  marginBottom: 8,
};

export function Section({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <div style={{ ...card, display: 'grid', gap: 12 }}>
      <div style={label}>{heading}</div>
      {children}
    </div>
  );
}
