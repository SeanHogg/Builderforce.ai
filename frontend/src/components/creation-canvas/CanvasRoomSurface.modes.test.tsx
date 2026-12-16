import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { defaultCanvasRoomDesign } from '@builderforce/creation-canvas-contract';

/**
 * regression: moving the room's 3D pieces into `@builderforce/stage3d` must leave the
 * room's three modes — Look, Walk, Design — exactly as they were. Each mode button is
 * there, and choosing it mounts what that mode is made of:
 *
 *   Look   → the orbit camera (the stage in `orbit` mode, drei's OrbitControls as its input)
 *   Walk   → the LAZILY loaded walk module (the only place physics is imported)
 *   Design → the designer rail
 *
 * WebGL is stood in for the way `StageViewport.test.tsx` does: the stage is a plain element
 * that renders the controller it was handed, so nothing needs a GL context.
 */

const design = vi.hoisted(() => ({ value: null as unknown }));
const walkLoads = vi.hoisted(() => ({ count: 0 }));
const walkFault = vi.hoisted(() => ({ fail: false }));
const layerProps = vi.hoisted(() => ({ calls: [] as Array<{ designing?: { selectedId: string | null; Grip: unknown } }> }));
const boundaries = vi.hoisted(() => ({ seen: [] as Array<{ boundary: string; fallback: unknown }> }));
const crashReport = vi.hoisted(() => ({ reportRenderCrash: vi.fn(), recordedFailure: () => vi.fn() }));

vi.mock('@/lib/reportError', () => crashReport);
// A tripwire, with a narrow reach: it fires only if a file this test actually loads (the frontend
// room files, and stage3d's `/pure`, imported in the factory below) imports rapier. The stage3d main entry,
// walk module and room scene are mocked below, so it says nothing about them — the guard that
// walks the real static import graph is `CanvasRoomSurface.rapierFree.test.ts`.
vi.mock('@react-three/rapier', () => { throw new Error('rapier loaded'); });

vi.mock('@react-three/drei', () => ({
  OrbitControls: () => <div data-testid="orbit-controls" />,
}));

vi.mock('@builderforce/stage3d', async () => {
  // A plain import (`/pure` is not mocked), not `vi.importActual`: importActual fetches an aliased
  // source package by its `/@fs/` URL, which fails unless another file in the run already loaded it.
  const pure = await import('@builderforce/stage3d/pure');
  // The rig owns the orbit controls now: the stand-in stage mounts the (mocked) drei ones in orbit mode, as the real rig does.
  const { OrbitControls: Orbit } = await import('@react-three/drei');
  // The room's ONE drag preview is plain React: the real hook, so the designer's drags behave as they do in the app.
  const { useRoomDragPreview } = await import('../../../../packages/stage3d/src/room/useRoomDragPreview');
  return {
    ...pure,
    useRoomDragPreview,
    StageViewport: ({ view, children }: { view: { mode: string }; children: ReactNode }) => {
      return (
        <div data-testid="stage" data-view-mode={view.mode}>
          {view.mode === 'orbit' && <Orbit />}
          {children}
        </div>
      );
    },
    RoomScene: ({ children }: { children: ReactNode }) => <div data-testid="room-scene">{children}</div>,
    RoomFurnitureLayer: (props: { designing?: { selectedId: string | null; Grip: unknown } }) => {
      layerProps.calls.push(props);
      return null;
    },
    RoomGeometryProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  };
});

// The walk module is a separate chunk: evaluating this factory IS loading it.
vi.mock('@builderforce/stage3d/walk', () => {
  walkLoads.count += 1;
  return {
    RoomWalk: () => {
      // A chunk that fails to load throws while the lazy boundary renders; so does this.
      if (walkFault.fail) throw new Error('ChunkLoadError: loading chunk failed');
      return <div data-testid="room-walk" />;
    },
  };
});

// Records what each boundary was given, and otherwise IS the real boundary.
vi.mock('@/components/creation-canvas/room/LoadFailureBoundary', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/creation-canvas/room/LoadFailureBoundary')>();
  return {
    LoadFailureBoundary: (props: { boundary: string; fallback?: ReactNode; onFail: () => void; children: ReactNode }) => {
      boundaries.seen.push({ boundary: props.boundary, fallback: props.fallback });
      return <actual.LoadFailureBoundary {...props} />;
    },
  };
});
vi.mock('@/lib/canRenderWebgl', () => ({ canRenderWebgl: () => true }));
vi.mock('@/lib/useTheme', () => ({ useTheme: () => ({ theme: 'dark' }) }));
vi.mock('./canvasSurfaceActions', () => ({ useCanvasSurfaceActions: () => undefined }));
vi.mock('@/components/creation-canvas/canvasBoardBridge', () => ({ useCanvasBoardBridge: () => ({ edits: {}, objects: [] }) }));
vi.mock('@/components/creation-canvas/room/useRoomDesign', () => ({
  useRoomDesign: () => ({ design: design.value, rooms: [], active: null, editable: true, change: vi.fn(), applyPreset: vi.fn(), choose: vi.fn() }),
}));
vi.mock('./room/useBodyAnnouncer', () => ({ useBodyAnnouncer: () => vi.fn() }));
vi.mock('./room/useCreationLabels', () => ({ useCreationLabels: () => () => ({ title: '', kind: '', openLabel: '', openName: '' }) }));
vi.mock('@/components/creation-canvas/room/RoomDesignerRail', () => ({
  RoomDesignerRail: ({ designer }: { designer: { select: (id: string | null) => void } }) => (
    <button type="button" data-testid="designer-rail" onClick={() => designer.select('sofa-1')} />
  ),
}));
vi.mock('./room/RoomRoster', () => ({ RoomRoster: () => null }));
vi.mock('./room/RoomFallback', () => ({ RoomFallback: () => null }));
vi.mock('./room/CanvasRoomMedia', () => ({ CanvasRoomMedia: () => null }));
vi.mock('./room/renderPeerFace', () => ({ renderPeerFace: () => null }));
vi.mock('./room/renderRoomModel', () => ({ renderRoomModel: () => null }));
vi.mock('./room-stations/RoomStations', () => ({
  RoomStationPanel: () => null,
  RoomStationStands: () => null,
  useRoomStationInstances: () => [],
}));
// Alias and relative: the surface imports the relative path. An empty object is truthy, so
// canvas3dScene must return null — otherwise the real diorama mounts and reads scene.plane.
vi.mock('@/components/creation-canvas/world3d/RoomSessionDiorama', () => ({ RoomSessionDiorama: () => null }));
vi.mock('./world3d/RoomSessionDiorama', () => ({ RoomSessionDiorama: () => null }));
vi.mock('@/components/creation-canvas/world3d/RoomCreationItem', () => ({ RoomCreationItem: () => null }));
vi.mock('./world3d/RoomCreationItem', () => ({ RoomCreationItem: () => null }));
vi.mock('@/lib/canvas/canvas3d', () => ({ canvas3dScene: () => null }));

import { CanvasRoomSurface } from './CanvasRoomSurface';
import { FurnitureGrip } from './room/FurnitureGrip';

function mount() {
  design.value = defaultCanvasRoomDesign();
  return render(
    <CanvasRoomSurface
      sessionId="s1"
      sessionTitle="Standup"
      members={[{ userId: 'u1', displayName: 'Ada' }]}
      currentUserId="u1"
      live={{}}
      onPresence={vi.fn()}
      sceneInput={{ nodes: [] } as never}
      renderSession={() => null}
      creations={[]}
      onOpenCreation={vi.fn()}
      onExit={vi.fn()}
    />,
  );
}

describe('CanvasRoomSurface modes', () => {
  it('regression: offers Look, Walk and Design, starting in Look with the orbit controller', () => {
    mount();
    for (const id of ['look', 'walk', 'design']) expect(screen.getByTestId(`room-mode-${id}`)).toBeTruthy();
    expect(screen.getByTestId('room-mode-look').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('stage').getAttribute('data-view-mode')).toBe('orbit');
    expect(screen.getByTestId('orbit-controls')).toBeTruthy();
    expect(screen.queryByTestId('room-walk')).toBeNull();
    expect(screen.queryByTestId('designer-rail')).toBeNull();
  });

  it('regression: Walk mounts the lazily loaded walk module and leaves orbit', async () => {
    mount();
    expect(walkLoads.count).toBe(0);
    fireEvent.click(screen.getByTestId('room-mode-walk'));
    expect(await screen.findByTestId('room-walk')).toBeTruthy();
    expect(screen.getByTestId('stage').getAttribute('data-view-mode')).toBe('walk');
    expect(screen.queryByTestId('orbit-controls')).toBeNull();
    expect(walkLoads.count).toBe(1);
  });

  it('regression: Design mounts the designer rail and hands the furniture layer the frontend grip', () => {
    layerProps.calls.length = 0;
    mount();
    // Look: furniture is scenery, so the layer gets no designing handle.
    expect(layerProps.calls.length).toBeGreaterThan(0);
    expect(layerProps.calls.every((props) => props.designing === undefined)).toBe(true);

    layerProps.calls.length = 0;
    fireEvent.click(screen.getByTestId('room-mode-design'));
    expect(screen.getByTestId('designer-rail')).toBeTruthy();
    expect(screen.getByTestId('room-mode-design').getAttribute('aria-pressed')).toBe('true');
    const designing = layerProps.calls.map((props) => props.designing).filter(Boolean);
    expect(designing.length).toBeGreaterThan(0);
    expect(designing.every((handle) => handle!.Grip === FurnitureGrip)).toBe(true);

    // Nothing is picked on entering Design; picking a piece updates what the layer is told.
    expect(designing.every((handle) => handle!.selectedId === null)).toBe(true);
    layerProps.calls.length = 0;
    fireEvent.click(screen.getByTestId('designer-rail'));
    const afterSelect = layerProps.calls.map((props) => props.designing).filter(Boolean);
    expect(afterSelect.at(-1)?.selectedId).toBe('sofa-1');
    expect(afterSelect.at(-1)?.Grip).toBe(FurnitureGrip);

    // Back in Look the furniture is scenery again: no designing handle at all.
    fireEvent.click(screen.getByTestId('room-mode-look'));
    layerProps.calls.length = 0;
    fireEvent.click(screen.getByTestId('room-mode-walk'));
    expect(layerProps.calls.every((props) => props.designing === undefined)).toBe(true);
  });

  it('regression: the RoomWalk boundary sits inside the R3F canvas and so renders NO DOM fallback', async () => {
    boundaries.seen.length = 0;
    mount();
    fireEvent.click(screen.getByTestId('room-mode-walk'));
    await screen.findByTestId('room-walk');
    const walk = boundaries.seen.filter((entry) => entry.boundary === 'RoomWalk');
    expect(walk.length).toBeGreaterThan(0);
    // `undefined` would fall back to a <div>, which R3F rejects as not part of the THREE namespace.
    expect(walk.every((entry) => entry.fallback === null)).toBe(true);
  });

  it('regression: a walk chunk that fails to load reports it and falls back to Look', async () => {
    crashReport.reportRenderCrash.mockClear();
    walkFault.fail = true;
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      mount();
      fireEvent.click(screen.getByTestId('room-mode-walk'));
      await waitFor(() => expect(screen.getByTestId('room-mode-look').getAttribute('aria-pressed')).toBe('true'));
      expect(crashReport.reportRenderCrash).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ boundary: 'RoomWalk' }));
      expect(screen.getByTestId('stage').getAttribute('data-view-mode')).toBe('orbit');
    } finally {
      walkFault.fail = false;
      consoleError.mockRestore();
    }
  });
});
