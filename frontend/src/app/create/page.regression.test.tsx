/** regression: the `/create` route mounts the one World, with the canvas library as its list of sessions, not the library as a page. */
import type { ReactNode } from 'react';
import { render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('next/dynamic', async () => {
  const { lazy, Suspense } = await import('react');
  return {
    default: (load: () => Promise<(props: object) => ReactNode>) => {
      const Loaded = lazy(async () => ({ default: await load() }));
      return (props: object) => <Suspense fallback={null}><Loaded {...props} /></Suspense>;
    },
  };
});
vi.mock('@/lib/ProjectScopeContext', () => ({ useOptionalProjectScope: () => ({ currentProjectId: 7 }) }));
vi.mock('@/components/creation-canvas/worldBoard/WholeWorld', () => ({
  WholeWorld: ({ projectId, library }: { projectId: number | null; library: ReactNode }) => <section data-testid="whole-world" data-project={projectId}>{library}</section>,
}));
vi.mock('./CanvasLibraryClient', () => ({ default: () => <p>library</p> }));
vi.mock('@/lib/routeTeaserMetadata', () => ({ routeTeaserMetadata: vi.fn() }));

import CanvasWorldPage from './page';

it('regression: /create is the whole World of the chosen project, with the library inside it', async () => {
  render(<CanvasWorldPage />);
  const world = await screen.findByTestId('whole-world');
  expect(world.dataset.project).toBe('7');
  expect(within(world).getByText('library')).toBeTruthy();
  expect(screen.getAllByText('library')).toHaveLength(1);
});
