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
 *   finetune → <WebModelStudio>         (no active file → the Model Studio, not code)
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
vi.mock('./model-studio/WebModelStudio', () => ({
  WebModelStudio: () => <div data-testid="center-model-studio-panel" />,
}));

// --- Heavy collaborators, mocked to inert stubs ----------------------------
const previewFixture = vi.hoisted(() => ({ url: undefined as string | undefined }));
const LIVE_PREVIEW_URL = 'https://preview.example.test';

vi.mock('./builder/useWorkspaceRun', async (importOriginal) => {
  const original = await importOriginal<typeof import('./builder/useWorkspaceRun')>();
  return {
    ...original,
    useWorkspaceRun(args: Parameters<typeof original.useWorkspaceRun>[0]): ReturnType<typeof original.useWorkspaceRun> {
      const run = original.useWorkspaceRun(args);
      const previewUrl = previewFixture.url;
      return previewUrl ? { ...run, previewUrl, phase: 'live', previewPhase: 'live' } : run;
    },
  };
});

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
vi.mock('./model-studio/WebAITrainingPanel', () => ({ WebAITrainingPanel: () => <div /> }));
vi.mock('./AgentPublishPanel', () => ({ AgentPublishPanel: () => <div /> }));
vi.mock('./SitePublishPanel', () => ({ SitePublishPanel: () => <div /> }));
vi.mock('@/components/builder/VersionsPanel', () => ({ VersionsPanel: () => <div /> }));
vi.mock('@/components/builder/database/DatabasePanel', () => ({ DatabasePanel: () => <div /> }));
vi.mock('./AgentStateViewer', () => ({ AgentStateViewer: () => <div /> }));
vi.mock('./PreviewFrame', () => ({ PreviewFrame: () => <div data-testid="center-preview-frame" /> }));
vi.mock('./builder/DevicePreview', () => ({ DevicePreview: () => <div data-testid="center-device-preview" /> }));
vi.mock('./builder/MobileDevicePanel', () => ({ MobileDevicePanel: () => <div data-testid="mobile-device-panel" /> }));
vi.mock('./brain/BrainPanel', () => ({ BrainPanel: () => <div /> }));
vi.mock('./BuilderSettingsPanel', () => ({ BuilderSettingsPanel: () => <div /> }));
vi.mock('./ArtifactReviewModals', () => ({
  PrdReviewModal: () => <div />,
  TasksReviewModal: () => <div />,
}));

// Import AFTER mocks are registered.
import { WorkspaceCenter } from './builder/WorkspaceCenter';
import { WorkspaceOverlays } from './builder/WorkspaceOverlays';
import { WorkspaceSidePanels } from './builder/WorkspaceSidePanels';
import { useBuilderWorkspace } from './builder/useBuilderWorkspace';
import { serverFileStore } from '@/lib/workspace/workspaceFileStore';
import { useMemo } from 'react';
import type { FileEntry } from '@/lib/types';

function AppWorkspace({project, initialFiles}: {project: Project; initialFiles: FileEntry[]}) {
  const store = useMemo(() => serverFileStore(project.id), [project.id]);
  const ws = useBuilderWorkspace({store, name: project.name, modality: project.modality, initialFiles});
  return <><WorkspaceOverlays ws={ws} /><WorkspaceCenter ws={ws} hosted /><WorkspaceSidePanels ws={ws} visible /></>;
}
import type { Project } from '@/lib/types';

function makeProject(modality: string): Project {
  return {
    id: 1,
    name: 'Test',
    modality,
  } as unknown as Project;
}

describe('Canvas App workspace center-panel modality switch', () => {
  beforeEach(() => {
    cleanup();
    previewFixture.url = undefined;
  });

  it('evermind modality (no active file) mounts <EvermindStudioPanel>', () => {
    render(<AppWorkspace project={makeProject('evermind')} initialFiles={[]} />);
    expect(screen.getByTestId('center-evermind-panel')).toBeTruthy();
    expect(screen.queryByTestId('center-model-studio-panel')).toBeNull();
  });

  it('finetune modality (no active file) mounts the Model Studio (<WebModelStudio>)', () => {
    render(<AppWorkspace project={makeProject('finetune')} initialFiles={[]} />);
    expect(screen.getByTestId('center-model-studio-panel')).toBeTruthy();
    expect(screen.queryByTestId('center-evermind-panel')).toBeNull();
  });

  // Legacy `llm` projects predate the split; getModality aliases them to evermind,
  // so BuilderWorkspace must mount the Evermind studio for them.
  it('legacy llm modality mounts <EvermindStudioPanel>', () => {
    render(<AppWorkspace project={makeProject('llm')} initialFiles={[]} />);
    expect(screen.getByTestId('center-evermind-panel')).toBeTruthy();
    expect(screen.queryByTestId('center-model-studio-panel')).toBeNull();
  });

  it('designer modality mounts the preview/code view, not a studio panel', () => {
    previewFixture.url = LIVE_PREVIEW_URL;
    render(<AppWorkspace project={makeProject('designer')} initialFiles={[]} />);
    expect(screen.queryByTestId('center-evermind-panel')).toBeNull();
    expect(screen.queryByTestId('center-model-studio-panel')).toBeNull();
    // The designer center is the Preview frame (default centerView = 'preview').
    expect(screen.getByTestId('center-preview-frame')).toBeTruthy();
    // ...and it has no device slide-out; that belongs to Mobile.
    expect(screen.queryByTestId('mobile-device-panel')).toBeNull();
  });

  // Mobile shares Designer's Preview/Code chrome but frames the preview in a
  // device bezel, so the swap has to be the DevicePreview and not the plain one.
  it('mobile modality mounts the device preview instead of the plain frame', () => {
    previewFixture.url = LIVE_PREVIEW_URL;
    render(<AppWorkspace project={makeProject('mobile')} initialFiles={[]} />);
    expect(screen.getByTestId('center-device-preview')).toBeTruthy();
    expect(screen.queryByTestId('center-preview-frame')).toBeNull();
  });

  it('mobile modality mounts the scan-to-phone slide-out', () => {
    render(<AppWorkspace project={makeProject('mobile')} initialFiles={[]} />);
    expect(screen.getByTestId('mobile-device-panel')).toBeTruthy();
  });

  // The preview starts by itself, so a website project carries no Run button,
  // and before there is anything to run the preview says so instead of asking
  // the person to press one.
  it('designer has no Run button and an empty project explains the preview', () => {
    render(<AppWorkspace project={makeProject('designer')} initialFiles={[]} />);
    expect(screen.queryByText('ide.modality.designer.runLabel')).toBeNull();
    expect(screen.getByText('ide.workspace.emptyTitle')).toBeTruthy();
  });

  // Closed, the bottom panel is a status bar: run state, problems, the Terminal toggle.
  it('regression: the App place starts with its bottom panel closed', () => {
    render(<AppWorkspace project={makeProject('designer')} initialFiles={[]} />);
    expect(screen.queryByRole('tablist', { name: 'builderPanels.panelLabel' })).toBeNull();
  });
});
