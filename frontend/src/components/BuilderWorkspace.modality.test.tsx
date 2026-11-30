import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

/**
 * Center-panel modality switch regression (Consolidated Gap Register #143).
 *
 * modality.test.ts locks the registry FLAGS (evermind + finetune stay enabled),
 * but nothing rendered BuilderWorkspace to prove the center panel actually mounts the
 * right component per modality:
 *
 *   evermind → <EvermindStudioPanel>    (no active file → the studio panel, not code)
 *   finetune → <FinetuneStudioPanel>    (no active file → the studio panel, not code)
 *   designer → preview/code view        (the Preview/Code toggle chrome)
 *
 * BuilderWorkspace pulls in in-browser runtime / collaboration / brain / a dozen side panels —
 * all irrelevant to the center-panel decision — so we mock them to sentinels
 * and assert ONLY which center component renders for each `project.modality`.
 */

// --- Center-panel sentinels (the thing under test) -------------------------
vi.mock('./EvermindStudioPanel', () => ({
  EvermindStudioPanel: () => <div data-testid="center-evermind-panel" />,
}));
vi.mock('./FinetuneStudioPanel', () => ({
  FinetuneStudioPanel: () => <div data-testid="center-finetune-panel" />,
}));

// --- Heavy collaborators, mocked to inert stubs ----------------------------
vi.mock('@/hooks/useProjectRuntime', () => ({
  useProjectRuntime: () => ({
    state: { status: 'idle' },
    mountFiles: vi.fn(),
    runCommandAndWait: vi.fn(),
    writeFile: vi.fn(),
    startShell: vi.fn(),
    startDevServer: vi.fn(),
  }),
}));
vi.mock('@/hooks/useCollaboration', () => ({
  useCollaboration: () => ({ doc: null, provider: null, connected: false }),
}));

// Partial: the workspace's composers (the media generator's prompt among them) read the
// mode list from the real module; only the context hooks are stubbed.
vi.mock('@/lib/brain', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/brain')>()),
  useRegisterBrainActions: () => {},
  useBrainContext: () => ({ setContext: vi.fn(), setOpen: vi.fn() }),
  useOptionalBrainContext: () => null,
  savePrd: vi.fn(),
  saveTasks: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  saveFile: vi.fn(),
  fetchFileContent: vi.fn(async () => ''),
  deleteFile: vi.fn(),
  fetchFiles: vi.fn(async () => []),
  updateProject: vi.fn(async () => ({})),
  // The workspace records one version per agent turn (`useProjectVersions`) and
  // shows "Saved · vN" in its header.
  projectCheckpointsApi: {
    list: vi.fn(async () => [{ id: 1, kind: 'baseline', changed: [] }, { id: 2, kind: 'auto', changed: ['src/App.jsx'] }]),
    create: vi.fn(async () => ({})),
    restore: vi.fn(async () => ({ restored: [], removed: [], missing: [] })),
  },
}));
// `AUTH_API_URL` as well as the token: `CodeEditor` pulls in
// `ChunkErrorBoundary`, which reaches `reportError.ts`, which builds
// `QUALITY_INGEST_ENDPOINT` from it at MODULE level. A mock missing an export
// the graph reads at import time fails the whole suite before a single test
// runs, which is why this reads as "0 test" rather than as an assertion.
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  getStoredTenantToken: () => 'tok',
  AUTH_API_URL: 'http://test',
}));
vi.mock('@/lib/apiClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/apiClient')>()),
  getApiBaseUrl: () => 'http://test',
}));
vi.mock('@/components/ConfirmProvider', () => ({ useConfirm: () => vi.fn(async () => true) }));

// --- The remaining side panels / chrome: render nothing --------------------
vi.mock('./FileExplorer', () => ({ FileExplorer: () => <div /> }));
vi.mock('./CodePane', () => ({ CodePane: () => <div data-testid="center-code-pane" /> }));
vi.mock('./Terminal', () => ({ Terminal: () => <div /> }));
vi.mock('./AITrainingPanel', () => ({ AITrainingPanel: () => <div /> }));
vi.mock('./AgentPublishPanel', () => ({ AgentPublishPanel: () => <div /> }));
vi.mock('./SitePublishPanel', () => ({ SitePublishPanel: () => <div /> }));
vi.mock('@/components/builder/VersionsPanel', () => ({ VersionsPanel: () => <div /> }));
vi.mock('@/components/builder/database/DatabasePanel', () => ({ DatabasePanel: () => <div /> }));
vi.mock('./AgentStateViewer', () => ({ AgentStateViewer: () => <div /> }));
vi.mock('./PreviewFrame', () => ({ PreviewFrame: () => <div data-testid="center-preview-frame" /> }));
vi.mock('./builder/DevicePreview', () => ({ DevicePreview: () => <div data-testid="center-device-preview" /> }));
vi.mock('./builder/MobileDevicePanel', () => ({ MobileDevicePanel: () => <div data-testid="mobile-device-panel" /> }));
vi.mock('./builder/BuilderProjectsSlideOutPanel', () => ({ BuilderProjectsSlideOutPanel: () => <div /> }));
vi.mock('./brain/BrainPanel', () => ({ BrainPanel: () => <div /> }));
vi.mock('./BuilderSettingsPanel', () => ({ BuilderSettingsPanel: () => <div /> }));
vi.mock('./ArtifactReviewModals', () => ({
  PrdReviewModal: () => <div />,
  TasksReviewModal: () => <div />,
}));

// Import AFTER mocks are registered.
import { BuilderWorkspace } from './BuilderWorkspace';
import type { Project } from '@/lib/types';

function makeProject(modality: string): Project {
  return {
    id: 1,
    name: 'Test',
    modality,
  } as unknown as Project;
}

describe('BuilderWorkspace center-panel modality switch', () => {
  beforeEach(() => cleanup());

  it('evermind modality (no active file) mounts <EvermindStudioPanel>', () => {
    render(<BuilderWorkspace project={makeProject('evermind')} initialFiles={[]} />);
    expect(screen.getByTestId('center-evermind-panel')).toBeTruthy();
    expect(screen.queryByTestId('center-finetune-panel')).toBeNull();
  });

  it('finetune modality (no active file) mounts <FinetuneStudioPanel>', () => {
    render(<BuilderWorkspace project={makeProject('finetune')} initialFiles={[]} />);
    expect(screen.getByTestId('center-finetune-panel')).toBeTruthy();
    expect(screen.queryByTestId('center-evermind-panel')).toBeNull();
  });

  // Legacy `llm` projects predate the split; getModality aliases them to evermind,
  // so BuilderWorkspace must mount the Evermind studio for them.
  it('legacy llm modality mounts <EvermindStudioPanel>', () => {
    render(<BuilderWorkspace project={makeProject('llm')} initialFiles={[]} />);
    expect(screen.getByTestId('center-evermind-panel')).toBeTruthy();
    expect(screen.queryByTestId('center-finetune-panel')).toBeNull();
  });

  it('designer modality mounts the preview/code view, not a studio panel', () => {
    render(<BuilderWorkspace project={makeProject('designer')} initialFiles={[]} />);
    expect(screen.queryByTestId('center-evermind-panel')).toBeNull();
    expect(screen.queryByTestId('center-finetune-panel')).toBeNull();
    // The designer center is the Preview frame (default centerView = 'preview').
    expect(screen.getByTestId('center-preview-frame')).toBeTruthy();
    // ...and it has no device slide-out; that belongs to Mobile.
    expect(screen.queryByTestId('mobile-device-panel')).toBeNull();
  });

  // Mobile shares Designer's Preview/Code chrome but frames the preview in a
  // device bezel, so the swap has to be the DevicePreview and not the plain one.
  it('mobile modality mounts the device preview instead of the plain frame', () => {
    render(<BuilderWorkspace project={makeProject('mobile')} initialFiles={[]} />);
    expect(screen.getByTestId('center-device-preview')).toBeTruthy();
    expect(screen.queryByTestId('center-preview-frame')).toBeNull();
  });

  it('mobile modality mounts the scan-to-phone slide-out', () => {
    render(<BuilderWorkspace project={makeProject('mobile')} initialFiles={[]} />);
    expect(screen.getByTestId('mobile-device-panel')).toBeTruthy();
  });

  // The preview starts by itself, so a website project carries no Run button,
  // and before there is anything to run the preview says so instead of asking
  // the person to press one.
  it('designer has no Run button and an empty project explains the preview', () => {
    render(<BuilderWorkspace project={makeProject('designer')} initialFiles={[]} />);
    expect(screen.queryByText('ide.modality.designer.runLabel')).toBeNull();
    expect(screen.getByText('ide.workspace.emptyTitle')).toBeTruthy();
  });

  // One header row: a host (Studio) hands its actions to the workspace header
  // instead of stacking a second bar of actions above it.
  it('renders the host actions inside the workspace header', () => {
    render(
      <BuilderWorkspace
        project={makeProject('designer')}
        initialFiles={[]}
        headerLeading={<span data-testid="host-brand" />}
        headerTrailing={<span data-testid="host-actions" />}
      />,
    );
    const header = screen.getByRole('banner');
    expect(header.contains(screen.getByTestId('host-brand'))).toBe(true);
    expect(header.contains(screen.getByTestId('host-actions'))).toBe(true);
  });

  // The header reads as "Projects / <name>" and says the work is kept ("Saved · v2").
  it('shows the projects breadcrumb and the saved version in the header', async () => {
    render(<BuilderWorkspace project={makeProject('designer')} initialFiles={[]} />);
    const header = screen.getByRole('banner');
    expect(header.textContent).toContain('ide.workspace.projects');
    expect(await screen.findByText(/^ide\.workspace\.savedVersion 2$/)).toBeTruthy();
  });

  // Closed, the bottom panel is a status bar: run state, problems, the Terminal toggle.
  it('starts with the bottom panel as a status bar', () => {
    render(<BuilderWorkspace project={makeProject('designer')} initialFiles={[]} />);
    expect(screen.getByText('builderPanels.noProblemsShort')).toBeTruthy();
    expect(screen.queryByRole('tablist', { name: 'builderPanels.panelLabel' })).toBeNull();
  });
});
