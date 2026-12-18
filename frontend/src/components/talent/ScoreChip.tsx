/**
 * AI eval headline (0..100) as a translucent chip — mirrors the eval-score chip convention
 * (translucent bg + saturated text, readable in both themes). Shared by the employer Talent
 * view and the freelancer workspace so the score reads the same on both sides of a hire.
 * Both the tint and the text come from the theme's status tokens, so each theme recolours it.
 */
export function ScoreChip({ score }: { score: number }) {
  const fg = score >= 75 ? 'var(--success)' : score >= 50 ? 'var(--warning)' : 'var(--error)';
  return (
    <span
      style={{
        fontSize: 11,
        fontWeight: 800,
        padding: '3px 9px',
        borderRadius: 'var(--radius-sm)',
        background: `color-mix(in srgb, ${fg} 16%, transparent)`,
        color: fg,
        flexShrink: 0,
      }}
    >
      {Math.round(score)}
    </span>
  );
}
