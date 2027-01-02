import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let auth = { isAuthenticated: false, hasTenant: false };
let online = true;
const newCanvas = vi.fn();

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/hooks/useBrowserOnline', () => ({ useBrowserOnline: () => online }));
vi.mock('@/components/navigation/useNewCanvas', () => ({ useNewCanvas: () => ({ newCanvas }) }));
vi.mock('@/components/creation-sessions/CreationLibraryPanel', () => ({ CreationLibraryPanel: () => <div data-testid="workspace-library" /> }));
vi.mock('@/components/creation-sessions/CreationStarterPanel', () => ({ CreationStarterPanel: () => <div data-testid="starter-panel" /> }));
vi.mock('@/components/workspace/PendingDraftsNotice', () => ({ PendingDraftsNotice: () => <div data-testid="pending-drafts" /> }));
vi.mock('@/components/creation-canvas/library/CanvasDeviceBoards', () => ({ CanvasDeviceBoards: () => <div data-testid="device-boards" /> }));
vi.mock('@/components/creation-canvas/library/CanvasLibraryHero', () => ({ CanvasLibraryHero: () => null }));
vi.mock('@/components/creation-canvas/library/CanvasRecentProjects', () => ({ CanvasRecentProjects: () => null }));

import { LibraryInWorldContext } from '@/components/creation-sessions/libraryInWorld';
import CanvasLibraryPage from './CanvasLibraryClient';

const START = { name: 'canvasLibrary.startLocalCanvas' };

/** Which board list the page shows — exactly one, in every state — and whether it offers a start. */
function lists() {
  return {
    workspace: screen.queryByTestId('workspace-library') !== null,
    device: screen.queryByTestId('device-boards') !== null,
    start: screen.queryByRole('button', START) !== null,
  };
}

describe('CanvasLibraryPage — which board list shows', () => {
  beforeEach(() => {
    auth = { isAuthenticated: false, hasTenant: false };
    online = true;
    newCanvas.mockClear();
  });

  it('regression: signed in with a workspace and online, the workspace library shows and the device list does not', () => {
    auth = { isAuthenticated: true, hasTenant: true };
    render(<CanvasLibraryPage />);
    expect(lists()).toEqual({ workspace: true, device: false, start: false });
  });

  it('regression: signed out, the device list shows with a way to start a board', () => {
    render(<CanvasLibraryPage />);
    expect(lists()).toEqual({ workspace: false, device: true, start: true });
  });

  it('regression: signed in and online but with NO workspace, the device list shows (it used to show neither)', () => {
    auth = { isAuthenticated: true, hasTenant: false };
    render(<CanvasLibraryPage />);
    expect(lists()).toEqual({ workspace: false, device: true, start: true });
  });

  it('regression: offline with a workspace, the device list AND the start button show, and starting goes through the one new-board action', () => {
    auth = { isAuthenticated: true, hasTenant: true };
    online = false;
    render(<CanvasLibraryPage />);
    expect(lists()).toEqual({ workspace: false, device: true, start: true });
    fireEvent.click(screen.getByRole('button', START));
    expect(newCanvas).toHaveBeenCalledTimes(1);
  });

  it('regression: a start that did not leave the page gives the button back', async () => {
    let settle: (left: boolean) => void = () => undefined;
    newCanvas.mockReturnValueOnce(new Promise<boolean>((resolve) => { settle = resolve; }));
    render(<CanvasLibraryPage />);
    fireEvent.click(screen.getByRole('button', START));
    expect(screen.getByRole('button', START)).toBeDisabled();
    settle(false);
    await waitFor(() => expect(screen.getByRole('button', START)).toBeEnabled());
  });

  it('regression: in a World a device board gets its place on the ground first; a workspace\'s own one offline is started as before', () => {
    const start = vi.fn(), world = { shown: null, start, has: () => false, details: vi.fn(), mergeTwo: () => false, changed: vi.fn() };
    const page = () => render(<LibraryInWorldContext.Provider value={world}><CanvasLibraryPage /></LibraryInWorldContext.Provider>);
    page();
    fireEvent.click(screen.getByRole('button', START));
    expect(start).toHaveBeenCalledTimes(1);
    expect(newCanvas).not.toHaveBeenCalled();
    cleanup();
    auth = { isAuthenticated: true, hasTenant: true };
    online = false;
    page();
    fireEvent.click(screen.getByRole('button', START));
    expect(newCanvas).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('regression: unsaved boards are listed once — the pending list shows only beside the workspace library, never with the device list', () => {
    render(<CanvasLibraryPage />);
    expect(screen.queryByTestId('pending-drafts')).toBeNull();
    cleanup();
    auth = { isAuthenticated: true, hasTenant: true };
    render(<CanvasLibraryPage />);
    expect(screen.getByTestId('pending-drafts')).toBeInTheDocument();
  });
});
