import { useCallback, type MouseEvent } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useConfirm } from '@/components/ConfirmProvider';
import { useOptionalActiveCanvas } from '@/lib/canvas/ActiveCanvasContext';
import { CANVAS_ROUTE } from '@/lib/canvas/canvasHost';

/**
 * The guard on leaving the board for the composer home, the canvas library (the rail's Home link).
 *
 * The library is outside the stage, so going there ends a Brain turn that
 * is still building, and an agent's run the board hosts. While the board on stage says so, the click is held and the person
 * is asked first; otherwise (or off a board, or already on the home) the link behaves as a
 * plain link. Returns the link's `onClick`; `onLeave` runs whenever the person does leave
 * (e.g. closing the mobile drawer).
 */
export function useLeaveBoardGuard(onLeave?: () => void): (event: MouseEvent<HTMLElement>) => void {
  const t = useTranslations('nav.rail');
  const router = useRouter();
  const pathname = usePathname() || '';
  const confirm = useConfirm();
  const busy = useOptionalActiveCanvas()?.busy ?? false;
  const leavingForHome = pathname !== CANVAS_ROUTE;

  return useCallback((event) => {
    if (!busy || !leavingForHome) { onLeave?.(); return; }
    event.preventDefault();
    void confirm({ title: t('leaveTitle'), message: t('leaveMessage'), confirmLabel: t('leaveConfirm') })
      .then((leave) => {
        if (!leave) return;
        onLeave?.();
        router.push(CANVAS_ROUTE);
      });
  }, [busy, confirm, leavingForHome, onLeave, router, t]);
}
