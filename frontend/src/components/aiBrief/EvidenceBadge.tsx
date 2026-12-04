import { useTranslations } from 'next-intl';
import type { EvidenceLevel } from '@builderforce/ai-brief-contract';
import { Badge, type BadgeTone } from '@/components/ui/Badge';

/**
 * How well the source backs an item up. `verified` and `claim` are told apart by
 * a glyph AND a text label, never by colour alone: the tone is reinforcement.
 */
const EVIDENCE_PRESENTATION: Record<EvidenceLevel, { tone: BadgeTone; glyph: string }> = {
  verified: { tone: 'success', glyph: '✓' },
  claim: { tone: 'warning', glyph: '!' },
  unknown: { tone: 'neutral', glyph: '?' },
};

export function EvidenceBadge({ evidence }: { evidence: EvidenceLevel }) {
  const t = useTranslations('aiBrief');
  const { tone, glyph } = EVIDENCE_PRESENTATION[evidence];
  return (
    <Badge tone={tone} title={t(`evidenceHelp.${evidence}` as never)}>
      <span aria-hidden="true">{glyph}</span> {t(`evidence.${evidence}` as never)}
    </Badge>
  );
}
