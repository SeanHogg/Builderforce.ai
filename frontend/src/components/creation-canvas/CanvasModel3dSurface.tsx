/*
 * No `'use client'` here on purpose — same reason `CanvasWorldView.tsx` states it: this is
 * imported only through `canvasLazyPanels.ts` as a `dynamic(..., { ssr: false })` import
 * (WebGL has no server-side render), under `CreationCanvas.tsx`, which declares the boundary.
 */
import { lazy, Suspense, useCallback, useMemo, useRef, useState } from 'react';
import { STAGE_TOKENS } from '@builderforce/design-system/tokens';
import { useStageTokens } from '@builderforce/stage3d/stage';
import { useTranslations } from 'next-intl';
import styles from './styles/creativeEditors.module.css';
import { CanvasFullscreenAction } from './CanvasFullscreenAction';
import { CanvasObjectSurface } from './CanvasObjectSurface';
import { Model3dExportRow } from './model3d/Model3dExportRow';
import { Model3dParts } from './model3d/Model3dParts';
import { Model3dViewport } from './model3d/Model3dViewport';
import { useModel3dEditor } from './model3d/useModel3dEditor';
import editor from './model3d/model3dEditor.module.css';
import { boardModelFile } from '@/lib/canvas/boardModelFile';
import type { CreationNodeData } from './types';

/** Loaded with the first model that is a file: one built from parts needs none of it. */
const Model3dFileView = lazy(() => import('./model3d/Model3dFileView'));

export interface CanvasModel3dSurfaceProps {
  data: CreationNodeData;
  onExit: () => void;
  /** Absent on a read-only view: the model orbits and parts can be looked at, nothing is changed. */
  onEdit?: (patch: Partial<CreationNodeData>) => void;
}

/**
 * CanvasModel3dSurface — the `model3d` surface: a model at full size, in 3D.
 *
 * A card can preview a solid but not turn it, so this gives it the axis the card lacks: an
 * orbit camera (one finger orbits, two pan and pinch), tap-to-select parts, and the part
 * list and fields beside it (below it at phone width). A model that is a file, dropped
 * here or exported, is drawn from that file instead (`boardModelFile`). It writes the same `modelState`
 * the card does, through the `onEdit` the host hands every object surface.
 */
export function CanvasModel3dSurface({ data, onExit, onEdit }: CanvasModel3dSurfaceProps) {
  const t = useTranslations('canvas.kinds.model3d');
  // A callback ref, as `CadBody` does: the element is state, so the token reader re-runs when it mounts. `stageRef` is the same element for the full-screen action.
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageEl, setStageEl] = useState<HTMLDivElement | null>(null);
  const bindStage = useCallback((element: HTMLDivElement | null) => { stageRef.current = element; setStageEl(element); }, []);
  // The shell declares `--stage-*` (plain colours, never the board's gradient); the one token reader resolves them. Until it has, nothing is drawn — no placeholder colours.
  const tokens = useStageTokens(stageEl, STAGE_TOKENS);
  const colors = useMemo(() => (tokens
    ? { background: tokens.bg, grid: tokens.grid, gridSection: tokens.gridSection, envelope: tokens.envelope, accent: tokens.accent }
    : null), [tokens]);
  const model = useModel3dEditor(data, onEdit);
  const { state, editable, selection, setSelection, actions } = model;
  const selected = useMemo(() => new Set(selection), [selection]);

  const pick = useCallback((id: string, additive: boolean) => {
    setSelection((current) => (additive
      ? (current.includes(id) ? current.filter((existing) => existing !== id) : [...current, id])
      : (current.length === 1 && current[0] === id ? [] : [id])));
  }, [setSelection]);
  const clear = useCallback(() => setSelection([]), [setSelection]);

  const file = useMemo(() => boardModelFile(data), [data]);
  // A model that is a file has no parts to edit: it is looked at.
  if (file) return <CanvasObjectSurface surface="model3d" data={data} onExit={onExit} actions={<CanvasFullscreenAction target={stageRef} />}>
    <div className={editor.stage} ref={bindStage}>
      {colors ? <Suspense fallback={null}>
        <Model3dFileView key={file.url} file={file} color={colors.envelope} label={t('viewportLabel', { title: String(data.title ?? '') })} />
      </Suspense> : null}
      <div className={editor.panel}>
        <p className={editor.panelHint}>{t('viewOnlyHint')}</p>
        {data.subtitle && <p className={editor.panelHint}>{data.subtitle}</p>}
      </div>
    </div>
  </CanvasObjectSurface>;

  return <CanvasObjectSurface surface="model3d" data={data} onExit={onExit} actions={<CanvasFullscreenAction target={stageRef} />}>
    <div className={editor.stage} ref={bindStage}>
      {colors ? <Model3dViewport
        state={state}
        selection={selected}
        colors={colors}
        label={t('viewportLabel', { title: String(data.title ?? '') })}
        onSelect={pick}
        onClearSelection={clear}
      /> : null}
      <div className={editor.panel}>
        <p className={editor.panelHint}>{t(editable ? 'hint' : 'viewOnlyHint')}</p>
        <Model3dParts
          state={state}
          selection={selection}
          editable={editable}
          onSelect={setSelection}
          onAdd={actions.add}
          onRemove={actions.remove}
          onPatch={actions.patch}
          onMove={actions.move}
          onGroup={actions.group}
        />
        <div className={styles.editor}>
          <Model3dExportRow status={model.exporter.status} hasParts={state.entities.length > 0} approximated={model.approximated} onExport={model.exporter.run} />
        </div>
      </div>
    </div>
  </CanvasObjectSurface>;
}
