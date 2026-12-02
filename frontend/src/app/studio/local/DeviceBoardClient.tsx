'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import CreationSessionClient from '@/components/canvas/CreationSessionClient';
import { useBoardSyncOutcome } from '@/components/canvas/useBoardSyncOutcome';
import { useAuth } from '@/lib/AuthContext';
import { canvasLensSessionPath, isCanvasLens, type CanvasLens } from '@/lib/canvasLens';
import { DEVICE_BOARD_PARAM, isBrowserOnline, isDeviceBoardId } from '@/lib/studio/studioHost';

/** The board named by `?board=`, opened from this device's replica. */
function DeviceBoard({ boardId, lens }: { boardId: string; lens: CanvasLens }) {
  const router = useRouter();
  const params = useSearchParams();
  const { isAuthenticated, hasTenant } = useAuth();
  // Once the server has accepted the board it has a server page: while online, the address moves to it
  // (never before, which would be a 404). A guest's board is never accepted and stays here.
  useBoardSyncOutcome(boardId, isAuthenticated && hasTenant, () => {
    if (!isBrowserOnline()) return;
    const query = Object.fromEntries(params.entries());
    delete query[DEVICE_BOARD_PARAM];
    delete query.lens;
    router.replace(canvasLensSessionPath(lens, boardId, query));
  });
  return <CreationSessionClient sessionId={boardId} lens={lens} />;
}

export default function DeviceBoardClient() {
  const t = useTranslations('studio.deviceBoard');
  const params = useSearchParams();
  const boardId = params.get(DEVICE_BOARD_PARAM);
  if (!isDeviceBoardId(boardId)) return <p role="alert" style={{ padding: 24 }}>{t('notFound')}</p>;
  const lensParam = params.get('lens');
  return <DeviceBoard boardId={boardId.toLowerCase()} lens={isCanvasLens(lensParam) ? lensParam : 'studio'} />;
}
