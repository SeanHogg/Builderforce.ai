export function DrillButton({ label, onClick, coral }: { label: string; onClick: () => void; coral?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        padding: coral ? '6px 12px' : '6px 14px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)',
        background: 'transparent', color: coral ? 'var(--coral-bright)' : 'var(--accent)', cursor: 'pointer',
        fontWeight: 600, fontSize: '0.82rem', whiteSpace: 'nowrap',
      }}
    >
      {label} →
    </button>
  );
}
