import { useTranslations } from 'next-intl';
import type { RadarCategory } from '@builderforce/ai-brief-contract';
import { Badge } from '@/components/ui/Badge';

/** A radar category as a labelled chip. The label comes from `aiBrief.category.<key>`. */
export function RadarCategoryBadge({ category }: { category: RadarCategory }) {
  const t = useTranslations('aiBrief');
  return <Badge tone="accent">{t(`category.${category}` as never)}</Badge>;
}
