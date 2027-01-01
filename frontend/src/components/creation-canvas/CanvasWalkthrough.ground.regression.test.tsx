// @vitest-environment jsdom
import { createRef } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { CanvasWalkthroughStop } from '@/lib/canvasWalkthrough';
import type { SectionTourStep } from '@/components/onboarding/SectionTour';

/* regression: the walk marked a card on a board lying under the World, which nobody could see. */
const seen = vi.hoisted(() => ({ steps: [] as readonly { target?: string }[] }));
vi.mock('@/components/onboarding/SectionTour', () => ({ SectionTour: ({ steps }: { steps: readonly SectionTourStep[] }) => { seen.steps = steps; return <p>tour</p>; } }));

import { CanvasWalkthrough, type CanvasWalkthroughHandle } from './CanvasWalkthrough';

const STOPS: CanvasWalkthroughStop[] = [{ id: 's1', kind: 'note', objectIds: ['n1'], focusObjectId: 'n1', leadTitle: 'Brief', summary: '', count: 1, overflowKinds: 0 }];
afterEach(cleanup);

it('regression: each stop marks its object where it stands on the ground', () => {
  render(<>
    <button type="button" data-handle="object:n2" />
    <button type="button" data-handle="object:n1" data-testid="handle" />
    <CanvasWalkthrough ref={createRef<CanvasWalkthroughHandle>()} boardId="b" audienceId="u" stops={STOPS} onReveal={vi.fn()} />
  </>);
  expect([...document.querySelectorAll(seen.steps[0]!.target!)]).toEqual([screen.getByTestId('handle')]);
});
