'use client';

import { useEffect, useState } from 'react';
import { useBrowserOnline } from '@/hooks/useBrowserOnline';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import CreationSessionClient from '@/components/canvas/CreationSessionClient';
import { useBoardSyncOutcome } from '@/components/canvas/useBoardSyncOutcome';
import { useAuth } from '@/lib/AuthContext';
import { canvasLensSessionPath } from '@/lib/canvasLens';
import { DEVICE_BOARD_PARAM, isDeviceBoardId } from '@/lib/studio/studioHost';

/** The board named by `?board=`, opened from this device's replica. */
function DeviceBoard({ boardId }: { boardId: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const { isAuthenticated, hasTenant } = useAuth();
  // Once the server has accepted the board it has a server page: while online, the address moves to it
  // (never before, which would be a 404). A guest's board is never accepted and stays here.
  const online = useBrowserOnline();
  const [acceptedId, setAcceptedId] = useState<string | null>(null);
  useBoardSyncOutcome(boardId, isAuthenticated && hasTenant, setAcceptedId);
  useEffect(() => {
    if (!online || acceptedId !== boardId || !isAuthenticated || !hasTenant) return;
    const query = new URLSearchParams(params);
    query.delete(DEVICE_BOARD_PARAM);
    query.delete('lens');
    router.replace(canvasLensSessionPath('canvas', boardId, query));
  }, [acceptedId, boardId, hasTenant, isAuthenticated, online, params, router]);
  return <CreationSessionClient sessionId={boardId} />;
}

export default function DeviceBoardClient() {
  const t = useTranslations('studio.deviceBoard');
  const params = useSearchParams();
  const boardId = params.get(DEVICE_BOARD_PARAM);
  if (!isDeviceBoardId(boardId)) return <p role="alert" style={{ padding: 24 }}>{t('notFound')}</p>;
  return <DeviceBoard key={boardId} boardId={boardId.toLowerCase()} />;
}
