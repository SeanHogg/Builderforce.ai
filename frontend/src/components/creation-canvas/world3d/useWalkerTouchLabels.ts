import { useTranslations } from 'next-intl';
import type { WalkerTouchLabels } from '@builderforce/stage3d/walk/controls';

/** The touch pad's strings from the app's catalogue, for the shared `WalkerTouchControls`. */
export function useWalkerTouchLabels(): WalkerTouchLabels {
  const t = useTranslations('creationCanvas.surface.world.touch');
  return {
    group: t('label'),
    forward: t('forward'),
    back: t('back'),
    left: t('left'),
    right: t('right'),
    jump: t('jump'),
  };
}
