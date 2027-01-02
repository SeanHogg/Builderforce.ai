/*
 * No `'use client'` — loaded only by the model surface, which is itself reached
 * through a `dynamic(..., { ssr: false })` import, since WebGL has no server-side render.
 */
import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { RoomFurnitureModel } from '@builderforce/creation-canvas-contract';
import { refusalText } from '@builderforce/knowledge-graph-view';
import { ModelOrbitView, uploadedModelRenderer, useUploadedModel } from '@builderforce/stage3d';
import { readCanvasMediaBytes } from '@/lib/canvasMediaStore';
import { useWebRoomLabels } from '../room/useWebRoomLabels';
import styles from './model3dEditor.module.css';

const FULL_SIZE: [number, number, number] = [1, 1, 1];

/**
 * A 3D model that is a file, drawn from that file: the same reader and the same component as on its plinth in the World, so it is
 * read once for both. `color` paints a file that carries no materials. A file that cannot be shown says why.
 */
export default function Model3dFileView({ file, color, label }: { file: RoomFurnitureModel; color: string; label: string }) {
  const t = useTranslations('agentWorldShell');
  const labels = useWebRoomLabels();
  const read = useUploadedModel(readCanvasMediaBytes, file);
  const words = useMemo(() => ({ loading: t('modelLoading'), failed: t('modelFailed') }), [t]);
  const draw = useMemo(() => uploadedModelRenderer(readCanvasMediaBytes, words), [words]);
  const paint = useMemo(() => ({ color, roughness: 0.7, metalness: 0 }), [color]);
  if (!read?.model) {
    return <div className={styles.fileState}>
      <p role={read ? 'alert' : 'status'}>{read ? refusalText(read.error, labels) ?? words.failed : words.loading}</p>
    </div>;
  }
  const { size } = read.model.report;
  return <div className={styles.viewport} role="img" aria-label={label}>
    <ModelOrbitView size={size}>{draw({ model: file, paint, fallback: null, scale: FULL_SIZE, height: size[1] })}</ModelOrbitView>
  </div>;
}
