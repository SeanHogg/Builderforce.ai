/** What the web's Room design tab does outside the page, on a board: export the World, read and store models, and ask whom a piece can belong to. */
import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { canvasRoomDesignFrom, roomLayoutDesign, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { objectPlaceId } from '@/lib/canvas/worldPlaceIds';
import { readCanvasMediaBytes, uploadCanvasFile } from '@/lib/canvasMediaStore';
import { downloadBlob } from '@/lib/download';
import { loadRoomBindingLists } from '@/lib/sessionAgents/roomBindingLists';
import { stlFile } from '../../../../../packages/knowledge-graph-view/src/roomDesigner/railFixture';
import { CanvasBoardBridgeProvider } from '../canvasBoardBridge';
import { BoardWorldRoomProvider, privatePlaceIds, useBoardWorldRoom } from './boardWorldRoom';
import { WorldRoomDesignTab } from './WorldRoomDesignTab';

vi.mock('@/lib/useTheme', () => ({ useTheme: () => ({ theme: 'dark' }) }));
vi.mock('@builderforce/stage3d/palette', () => {
  const grey = new Proxy({}, { get: () => '#808080' });
  return { useRoomPalette: () => grey };
});
// The switch is on here: these are the ports that importing and exporting 3D files use.
vi.mock('../../../../../packages/knowledge-graph-view/src/roomDesigner/modelFilesOffered', () => ({ MODEL_FILES_OFFERED: true }));
// jsdom has no WebGL: the import page's preview is the one part left out.
vi.mock('../../../../../packages/knowledge-graph-view/src/roomDesigner/RoomModelPreview', () => ({ default: () => null }));
vi.mock('../chrome/canvasSessionContext', () => ({ useCanvasSessionFacts: () => ({ canEdit: true }) }));
vi.mock('../canvasActionsContext', () => ({ useCanvasActionGroup: () => ({ openPublishPanel: vi.fn() }) }));
vi.mock('@/lib/canvasMediaStore', () => ({ uploadCanvasFile: vi.fn(), readCanvasMediaBytes: vi.fn() }));
vi.mock('@/lib/download', () => ({ downloadJson: vi.fn(), downloadBlob: vi.fn() }));
vi.mock('@/lib/sessionAgents/roomBindingLists', () => ({ loadRoomBindingLists: vi.fn() }));
const viewer = vi.hoisted(() => ({ hasTenant: true }));
vi.mock('@/lib/viewerSession', () => ({ useViewerSession: () => viewer }));

const secret = (classification: string) => ({ classifications: [{ column: 'value', classification }] });
const MODEL_URL = 'https://files.example/part.stl';
const modelled = canvasRoomDesignFrom({
  ...roomLayoutDesign('standup'), schemaVersion: 3,
  furniture: [{ id: 'part-1', kind: 'model', position: [0, 0, 0], yaw: 0, scale: [1, 1, 1], model: { url: MODEL_URL, format: 'stl', size: [0.25, 1, 0.5] } }],
});

/** The tab in the World of a board with a room, a plan anybody may see and a confidential table. */
function openBoard({ design = roomLayoutDesign('standup'), persistence = 'server' }: { design?: CanvasRoomDesign; persistence?: 'server' | 'local' } = {}) {
  const patch = vi.fn<(id: string, fields: { roomDesign?: CanvasRoomDesign }) => void>();
  const places = [
    { id: objectPlaceId('plan'), title: 'Launch plan', landmark: 'card' as const },
    { id: objectPlaceId('pay'), title: 'Salaries', landmark: 'card' as const },
  ];
  function World({ nodes }: { nodes: readonly { id: string; data: object }[] }) {
    return <BoardWorldRoomProvider value={useBoardWorldRoom()} places={places} nodes={nodes}><WorldRoomDesignTab /></BoardWorldRoomProvider>;
  }
  function Board() {
    const [room, setRoom] = useState<object>({ kind: 'room', title: 'HQ', roomDesign: design });
    const objects = [
      { id: 'room-1', data: room },
      { id: 'plan', data: { kind: 'document', title: 'Launch plan', ...secret('internal') } },
      { id: 'pay', data: { kind: 'table', title: 'Salaries', ...secret('confidential') } },
    ];
    const edits = { patch: (id: string, fields: object) => { patch(id, fields); setRoom((was) => ({ ...was, ...fields })); }, add: vi.fn(), remove: vi.fn() };
    const bridge = { sessionId: 's1', persistence, objects, edits, agentNodes: [{ data: { manifestAgent: { id: 'content', role: 'Writer' } } }] };
    return <CanvasBoardBridgeProvider value={bridge as never}><World nodes={objects} /></CanvasBoardBridgeProvider>;
  }
  render(<Board />);
  return { patch };
}
/** The mocked words are their catalog keys. */
const key = (name: string) => new RegExp(`\\.${name}$`);
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name: key(name) }));
const importModel = async () => {
  press('uploadModel');
  fireEvent.change(screen.getByLabelText(key('uploadModel'), { selector: 'input' }), { target: { files: [stlFile()] } });
  await screen.findByRole('button', { name: key('importPlace') });
  press('importPlace');
};
const exportFile = async () => {
  press('exportPrepare');
  await screen.findByRole('button', { name: key('exportSave') });
  press('exportSave');
  expect(downloadBlob).toHaveBeenCalledTimes(1);
  return vi.mocked(downloadBlob).mock.calls[0]!;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(loadRoomBindingLists).mockResolvedValue({ choices: { person: [{ id: 'u1', name: 'Ada' }] } });
});

describe('an export', () => {
  it('of the whole World downloads a GLB with the board\'s objects named, but not the confidential one', async () => {
    openBoard();
    press('exportModel');
    fireEvent.click(screen.getByLabelText(key('exportWorld')));
    const [blob, fileName] = await exportFile();
    expect([fileName, blob.type]).toEqual(['hq.glb', 'model/gltf-binary']);
    const text = await blob.text();
    expect(text).toContain('Launch plan');
    expect(text).not.toContain('Salaries');
  });

  it('reads an uploaded model from the canvas\'s own storage', async () => {
    vi.mocked(readCanvasMediaBytes).mockImplementation(() => stlFile().arrayBuffer());
    openBoard({ design: modelled });
    press('exportModel');
    await exportFile();
    expect(readCanvasMediaBytes).toHaveBeenCalledWith(MODEL_URL, expect.any(AbortSignal));
    expect(screen.queryByText(key('exportOmittedModel'))).toBeNull();
  });
});

describe('an uploaded model', () => {
  it('is stored, and written into the board\'s room by its address', async () => {
    vi.mocked(uploadCanvasFile).mockResolvedValue({ url: 'https://files.example/stored', storageKey: 'stored' });
    const { patch } = openBoard();
    await importModel();
    await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
    const [id, { roomDesign }] = patch.mock.calls[0]!;
    expect(id).toBe('room-1');
    expect(roomDesign!.furniture.at(-1)).toMatchObject({ kind: 'model', model: { url: 'https://files.example/stored' } });
  });

  it('that could not be stored is said to have failed, and the board is not changed', async () => {
    vi.mocked(uploadCanvasFile).mockResolvedValue(null);
    const { patch } = openBoard();
    await importModel();
    expect((await screen.findByRole('alert')).textContent).toMatch(key('uploadFailed'));
    expect(patch).not.toHaveBeenCalled();
  });

  it('regression: of a guest, who has no workspace to keep it in, is not sent, and the guest is told why', async () => {
    viewer.hasTenant = false;
    try {
      const { patch } = openBoard({ persistence: 'local' });
      await importModel();
      expect((await screen.findByRole('alert')).textContent).toMatch(key('uploadNeedsAccount'));
      expect(uploadCanvasFile).not.toHaveBeenCalled();
      expect(patch).not.toHaveBeenCalled();
    } finally {
      viewer.hasTenant = true;
    }
  });
});

describe('whom a piece can belong to', () => {
  it.each([['server', 's1'], ['local', null]] as const)('is asked for with the app\'s own agents, on a %s board for session %s', async (persistence, sessionId) => {
    const { patch } = openBoard({ persistence });
    fireEvent.click(screen.getByTestId('room-add-desk'));
    await screen.findByRole('option', { name: 'Ada' });
    expect(vi.mocked(loadRoomBindingLists).mock.calls[0]![0]).toMatchObject({ sessionId, manifestAgents: [{ id: 'content', role: 'Writer' }] });
    fireEvent.change(screen.getByLabelText(key('belongsTo'), { selector: 'select' }), { target: { value: 'person:u1' } });
    expect(patch.mock.lastCall![1].roomDesign!.furniture.at(-1)).toMatchObject({ kind: 'desk', binding: { kind: 'person', id: 'u1' } });
  });

  it('regression: a guest, who has no workspace, is asked for nothing and told of no failure', async () => {
    viewer.hasTenant = false;
    try {
      openBoard({ persistence: 'local' });
      fireEvent.click(screen.getByTestId('room-add-desk'));
      expect(screen.getByLabelText(key('belongsTo'), { selector: 'select' })).toBeTruthy();
      await waitFor(() => expect(screen.queryByText(key('bindingsLoading'))).toBeNull());
      expect(screen.queryByRole('alert')).toBeNull();
      expect(loadRoomBindingLists).not.toHaveBeenCalled();
    } finally {
      viewer.hasTenant = true;
    }
  });
});

it('only the places of confidential and restricted objects are private', () => {
  const nodes = ['public', 'internal', 'confidential', 'restricted'].map((classification) => ({ id: classification, data: secret(classification) }));
  expect([...privatePlaceIds([...nodes, { id: 'unclassified', data: { title: 'Plan' } }])]).toEqual([objectPlaceId('confidential'), objectPlaceId('restricted')]);
});
