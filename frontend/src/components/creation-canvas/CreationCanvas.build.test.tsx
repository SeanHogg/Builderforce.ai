import type { ComponentProps } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CreationCanvas } from './CreationCanvas';
import { WorldCards, worldEdgePairs } from './testing/worldCards';
import { addWorldObject } from './testing/worldPlaces';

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
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());

// jsdom draws no 3D, so the objects on the real World's ground are drawn beside it (`WorldCards`).
vi.mock('./canvasLazyPanels', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./canvasLazyPanels')>();
  return { ...actual, CanvasWorldSurface: (props: ComponentProps<typeof actual.CanvasWorldSurface>) => <><actual.CanvasWorldSurface {...props} /><WorldCards /></> };
});

// No suite-level timeout override — see the note in `CreationCanvas.test.tsx`:
// the 15s cap was a mitigation for a render loop that no longer exists, and it
// now only cuts off heavy mounts when this file runs alongside the rest of
// `src/components` rather than on its own.
describe('Builder objects on the Canvas', () => {
  // The App surface is a remembered place (`writeCanvasSurface`), so a test that opens
  // it would otherwise start the next render there instead of on the World's ground.
  beforeEach(() => localStorage.clear());

  it('offers exactly the IDE project types and reports that no workspace exists yet', async () => {
    render(<CreationCanvas initialSurface="room" sessionId="builder-type-test" persistence="local" />);

    await addWorldObject('build');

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
    render(<CreationCanvas initialSurface="room" sessionId="builder-modality-test" persistence="local" />);

    await addWorldObject('build');
    fireEvent.change(screen.getByLabelText('What are you building'), { target: { value: 'mobile' } });

    expect((screen.getByLabelText('What are you building') as HTMLSelectElement).value).toBe('mobile');
    expect(screen.getAllByText('Mobile').length).toBeGreaterThan(0);
  });

  // A guest is not refused: the workspace is held in this browser (`localFileStore`)
  // and the App surface opens on it; "Keep your work" later promotes it to a project.
  it('gives an anonymous session a browser-held workspace and opens the App surface', async () => {
    render(<CreationCanvas initialSurface="room" sessionId="builder-guest-test" persistence="local" />);

    await addWorldObject('build');
    fireEvent.click(screen.getByRole('button', { name: 'Create the workspace' }));

    expect(await screen.findByTestId('canvas-app-surface')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /create an account/i })).not.toBeInTheDocument();
  });

  it('grows an authored Website into a connected Builder that builds a website', async () => {
    render(<CreationCanvas initialSurface="room" sessionId="builder-from-website-test" persistence="local" />);

    await addWorldObject('website');
    fireEvent.click(screen.getByRole('button', { name: 'Build this site with code' }));

    await waitFor(() => expect(screen.getByText(/Builder added/)).toBeInTheDocument());
    expect((screen.getByLabelText('What are you building') as HTMLSelectElement).value).toBe('designer');
    expect(worldEdgePairs().length).toBeGreaterThan(0);
  });
});
