import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { EvermindRegionKey } from '@/lib/evermindRegions';

export function useEvermindRegionNames(): Record<EvermindRegionKey, string> {
  const t = useTranslations('evermindBrain');
  return useMemo(() => ({
    neocortex: t('neocortex'),
    hippocampus: t('hippocampus'),
    personality: t('personality'),
    amygdala: t('amygdala'),
    hypothalamus: t('hypothalamus'),
    thalamus: t('thalamus'),
    basalGanglia: t('basalGanglia'),
  }), [t]);
}
