import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CreationCanvas } from './CreationCanvas';

/**
 * Builder objects — the in-browser website/app builder, on the Canvas.
 *
 * A Builder object owns a real IDE project: creating it provisions the project
 * through the same route the IDE dashboard uses, so the workspace is seeded with
 * the starter template its type selects, and opening it mounts the whole `<IDE>`
 * surface over the board.
 *
 * Deliberately its OWN file rather than another block inside `CreationCanvas.test.tsx`:
 * that suite is ~77 tests in one jsdom render and does not give a stable verdict
 * (see the Gap Register), so a new concern gets a new file it can fail honestly in.
 */

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));

vi.mock('@/components/ConfirmProvider', () => ({ useConfirm: () => vi.fn(async () => true) }));

/**
 * This suite asserts an ANONYMOUS session's account gate ("asks an anonymous
 * session to create an account before provisioning a workspace"). `hasAccount`
 * used to come from `CreationCanvas`'s own `useState`/`getStoredTenantToken()`
 * pair, which the global `@/lib/AuthContext` mock in `src/test/setup.ts`
 * (`hasTenant: true`, for the many RBAC-gated components that need a
 * signed-in default) never touched. Now that it reads
 * `useViewerSession().hasTenant`, that global mock reaches it too, and the
 * gate this suite is named for would stop opening. Override it back to
 * anonymous here, the same way `useSampleWorkspace.test.tsx` does.
 */
// An ANONYMOUS viewer — see the same mock in `CreationCanvas.test.tsx`. The global
// signed-in owner from `src/test/setup.ts` would skip the account gate this file asserts.
vi.mock('@/lib/viewerSession', () => ({ useViewerSession: () => ({ ready: true, hasTenant: false, tenantId: null }) }));
const toasts = vi.hoisted(() => ({ show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() }));
vi.mock('@/components/ToastProvider', () => ({ useToast: () => toasts }));

const nodeLookup = vi.hoisted(() => new Map<string, { width?: number; height?: number; style?: { width?: number; height?: number } }>());

vi.mock('@xyflow/react', async () => {
  const React = await import('react');
  const inert = () => null;
  return {
    ReactFlowProvider: ({ children }: { children: React.ReactNode }) => React.createElement(React.Fragment, null, children),
    ReactFlow: ({ nodes, edges = [], nodeTypes, onNodeClick, children }: { nodes: Array<{ id: string; type?: string; data: unknown; style?: { width?: number; height?: number } }>; edges?: Array<{ source: string; target: string }>; nodeTypes: Record<string, React.ComponentType<Record<string, unknown>>>; onNodeClick?: (event: unknown, node: unknown) => void; children?: React.ReactNode }) => React.createElement('div', { 'data-testid': 'flow', 'data-edge-pairs': edges.map((edge) => `${edge.source}:${edge.target}`).join(',') }, children, nodes.map((node) => {
      nodeLookup.set(node.id, node);
      const Component = nodeTypes[node.type || 'creation'];
      return Component ? React.createElement('div', { key: node.id, onClick: (event: React.MouseEvent<HTMLDivElement>) => onNodeClick?.(event, node) }, React.createElement(Component, { id: node.id, data: node.data, selected: false, width: node.style?.width, height: node.style?.height })) : null;
    })),
    useNodesState: (initial: unknown[]) => { const [nodes, setNodes] = React.useState(initial); return [nodes, setNodes, inert] as const; },
    useStore: (selector: (state: { nodeLookup: typeof nodeLookup }) => unknown) => selector({ nodeLookup }),
    useEdgesState: (initial: unknown[]) => { const [edges, setEdges] = React.useState(initial); return [edges, setEdges, inert] as const; },
    addEdge: (edge: unknown, edges: unknown[]) => [...edges, edge],
    Background: inert,
    // The board now draws remote cursors inside the viewport (`RemoteCursors`),
    // so the mock has to offer the portal — rendering children in place is all a
    // board test needs from it, and omitting it would crash any test that gives
    // the canvas a collaborator with a live pointer.
    ViewportPortal: ({ children }: { children?: React.ReactNode }) => React.createElement('div', { 'data-testid': 'viewport-portal' }, children),
    Controls: ({ children }: { children?: React.ReactNode }) => React.createElement('div', null, children),
    ControlButton: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => React.createElement('button', props, children),
    MiniMap: inert, Handle: inert, useNodeId: () => 'node', NodeResizer: inert,
    BackgroundVariant: { Dots: 'dots' }, MarkerType: { ArrowClosed: 'arrowclosed' }, Position: { Left: 'left', Right: 'right' },
    ConnectionMode: { Strict: 'strict', Loose: 'loose' },
  };
});

/**
 * By TESTID, not by role+name. Every object-picker entry carries
 * `data-testid="canvas-picker-<kind>"` for exactly this, and a name-filtered role
 * query has to build an accessible name for every button on a mounted canvas —
 * the whole picker, once it is open — which is most of what these four tests
 * were spending. The picker is closed until the board's toggle opens it, unlike
 * the legacy palette aside this replaced.
 */
async function addBuilder() {
  // The add door is on the Board's World object panel bar, drawn once the World loads.
  fireEvent.click(await screen.findByRole('button', { name: 'Add to the board' }));
  fireEvent.click(screen.getByTestId('canvas-picker-build'));
}

// No suite-level timeout override — see the note in `CreationCanvas.test.tsx`:
// the 15s cap was a mitigation for a render loop that no longer exists, and it
// now only cuts off heavy mounts when this file runs alongside the rest of
// `src/components` rather than on its own.
describe('Builder objects on the Canvas', () => {
  // The App surface is a remembered place (`writeCanvasSurface`), so a test that opens
  // it would otherwise start the next render there instead of on the board.
  beforeEach(() => localStorage.clear());

  it('offers exactly the IDE project types and reports that no workspace exists yet', async () => {
    render(<CreationCanvas initialSurface="graph" sessionId="builder-type-test" persistence="local" />);

    await addBuilder();

    expect(screen.getAllByText('Not created').length).toBeGreaterThan(0);
    const chooser = screen.getByLabelText('What are you building') as HTMLSelectElement;
    expect(chooser).not.toBeDisabled();
    expect([...chooser.options].map((option) => option.value)).toEqual(
      ['designer', 'mobile', 'webmobile', 'evermind', 'finetune', 'voice'],
    );
    expect(chooser.value).toBe('designer');
    expect(screen.getByRole('button', { name: 'Create the workspace' })).toBeInTheDocument();
  });

  // The type is what selects the starter template server-side, so it has to reach
  // the object — a chooser that only moved local state would seed the wrong app.
  it('carries the chosen type onto the object', async () => {
    render(<CreationCanvas initialSurface="graph" sessionId="builder-modality-test" persistence="local" />);

    await addBuilder();
    fireEvent.change(screen.getByLabelText('What are you building'), { target: { value: 'mobile' } });

    expect((screen.getByLabelText('What are you building') as HTMLSelectElement).value).toBe('mobile');
    expect(screen.getAllByText('Mobile').length).toBeGreaterThan(0);
  });

  // A guest is not refused: the workspace is held in this browser (`localFileStore`)
  // and the App surface opens on it; "Keep your work" later promotes it to a project.
  it('gives an anonymous session a browser-held workspace and opens the App surface', async () => {
    render(<CreationCanvas initialSurface="graph" sessionId="builder-guest-test" persistence="local" />);

    await addBuilder();
    fireEvent.click(screen.getByRole('button', { name: 'Create the workspace' }));

    expect(await screen.findByTestId('canvas-app-surface')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /create an account/i })).not.toBeInTheDocument();
  });

  it('grows an authored Website into a connected Builder that builds a website', async () => {
    render(<CreationCanvas initialSurface="graph" sessionId="builder-from-website-test" persistence="local" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-website'));
    fireEvent.click(screen.getByRole('button', { name: 'Build this site with code' }));

    await waitFor(() => expect(screen.getByText(/Builder added/)).toBeInTheDocument());
    expect((screen.getByLabelText('What are you building') as HTMLSelectElement).value).toBe('designer');
    expect(screen.getByTestId('flow').getAttribute('data-edge-pairs')).toMatch(/.+:.+/);
  });
});
