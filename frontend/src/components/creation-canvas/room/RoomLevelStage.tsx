import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { robloxLevelFromUrl } from '@/lib/gameTargets';
import type { RoomCreation } from '@/lib/canvas/roomCreations';
import { loadWorldViewport } from '../world3d/LazyWorldViewport';
import { LoadFailureBoundary } from './LoadFailureBoundary';
import styles from './room.module.css';

/** Shown while the level's chunk loads. */
function LevelLoading() {
  const t = useTranslations('common');
  return <p className={styles.levelEmpty} role="status" aria-busy="true">{t('loading')}</p>;
}

type ViewportComponent = Awaited<ReturnType<typeof loadWorldViewport>>;

/**
 * The same chunk the play surface loads, requested from an effect: it never runs on the server
 * (WebGL has no server render), and EVERY mount asks again, so a transient failure is retried
 * on the next visit instead of being cached. A failed load is stored and THROWN while rendering,
 * on every runtime, so it always reaches `LoadFailureBoundary` — whereas `next/dynamic` hands a
 * failed load to its `loading` component on some runtimes and throws it on others.
 */
function LevelViewport({ scene, spaceId }: { scene: Parameters<ViewportComponent>[0]['scene']; spaceId: string }) {
  const [Viewport, setViewport] = useState<ViewportComponent | null>(null);
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);
  useEffect(() => {
    let live = true;
    loadWorldViewport().then(
      (component) => { if (live) setViewport(() => component); },
      (error: unknown) => { if (live) setFailure({ error }); },
    );
    return () => { live = false; };
  }, []);
  if (failure) throw failure.error;
  return Viewport ? <Viewport scene={scene} mode="walk" spaceId={spaceId} /> : <LevelLoading />;
}

/**
 * A ROBLOX PLACE, PLAYED INSIDE THE ROOM.
 *
 * The level the place holds is walked right here, on the room's stage — the same
 * runtime, the same walker, the same scoring (`WorldViewport`) the play surface uses —
 * with one (X) back to the room it was standing in. It is announced as its own space
 * (the game's object id), so everyone else in the session playing it is drawn in it,
 * and nobody standing in the room is.
 *
 * What it does NOT run is the place's Luau: that runs on Roblox's own servers, and the
 * strip above the level says so rather than implying the scripts are live.
 */
export function RoomLevelStage({ creation, title, onBack, onOpenFull }: {
  creation: RoomCreation;
  title: string;
  onBack: () => void;
  /** Leave the room for the game's own surface — shipping, targets, full screen. */
  onOpenFull: () => void;
}) {
  const t = useTranslations('creationCanvas.surface.room.level');
  const tPlay = useTranslations('creationCanvas.surface.play');
  const level = useMemo(() => (creation.placeUrl ? robloxLevelFromUrl(creation.placeUrl) : null), [creation.placeUrl]);

  return (
    <div className={styles.levelStage} data-testid="room-level-stage">
      <div className={styles.levelStrip}>
        <strong className={styles.levelTitle}>{title}</strong>
        {level && <span className={styles.levelNote}>{tPlay('worldParts', { count: level.partCount })}</span>}
        <span className={styles.levelNote}>{tPlay('robloxScriptsNote')}</span>
        <button type="button" className={styles.levelBack} onClick={onOpenFull}>{t('openFull')}</button>
        <button type="button" className={styles.levelBack} onClick={onBack} aria-label={t('back')} data-testid="room-level-back">
          <span aria-hidden>✕</span>
          <span className={styles.levelBackLabel}>{t('back')}</span>
        </button>
      </div>
      {level
        ? (
          <div className={styles.levelViewport}>
            <LoadFailureBoundary boundary="RoomLevelStage" onFail={onBack}>
              <LevelViewport scene={level.scene} spaceId={creation.id} />
            </LoadFailureBoundary>
          </div>
        )
        : <p className={styles.levelEmpty} role="status">{t('empty')}</p>}
    </div>
  );
}
