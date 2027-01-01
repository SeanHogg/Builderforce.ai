/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useTranslations } from 'next-intl';
import type { IconBarItem } from '@builderforce/design-system/react';
import { canvasSessionAction, type CanvasSessionActionId } from '@/lib/canvasSessionActions';
import { ACTION_ICON } from '../CanvasSessionActions';
import { useCanvasHandlers } from './useCanvasSessionActionHandlers';

/**
 * Session actions as items of an `IconBar`: the name, the glyph and the tooltip are the registry's (`canvasSessionActions`), and
 * what pressing one does, and whether it is offered, is the one handler record's. A withdrawn action gives no item.
 */
export function useSessionActionItems(): (ids: readonly CanvasSessionActionId[]) => IconBarItem[] {
  const t = useTranslations('creationCanvas');
  const handlers = useCanvasHandlers();
  return (ids) => ids.flatMap((id): IconBarItem[] => {
    const handler = handlers[id];
    if (!handler || handler.available === false) return [];
    const def = canvasSessionAction(id);
    return [{
      id,
      label: t(def.labelKey as 'share'),
      onLabel: def.activeLabelKey ? t(def.activeLabelKey as 'share') : undefined,
      title: def.titleKey ? t(def.titleKey as 'share') : undefined,
      icon: ACTION_ICON[id],
      disabled: handler.disabled,
      pressed: def.state === 'none' ? undefined : handler.active === true,
      run: handler.run,
    }];
  });
}
