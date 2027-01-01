// @vitest-environment jsdom
import { createRef } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { CanvasWalkthroughStop } from '@/lib/canvasWalkthrough';
import type { SectionTourStep } from '@/components/onboarding/SectionTour';

/* regression: in the World the walk marked the card on the board lying under it, which nobody could see. */
const seen = vi.hoisted(() => ({ steps: [] as readonly { target?: string }[] }));
vi.mock('@/components/onboarding/SectionTour', () => ({ SectionTour: ({ steps }: { steps: readonly SectionTourStep[] }) => { seen.steps = steps; return <p>tour</p>; } }));

import { CanvasWalkthrough, type CanvasWalkthroughHandle } from './CanvasWalkthrough';

const STOPS: CanvasWalkthroughStop[] = [{ id: 's1', kind: 'note', objectIds: ['n1'], focusObjectId: 'n1', leadTitle: 'Brief', summary: '', count: 1, overflowKinds: 0 }];
afterEach(cleanup);

it.each([
  [true, 'handle'],
  [false, 'card'],
])('regression: each stop marks what is on show (ground %s)', (onGround, marked) => {
  render(<>
    <div className="react-flow__node" data-id="n1" data-testid="card" />
    <button type="button" data-handle="object:n1" data-testid="handle" />
    <CanvasWalkthrough ref={createRef<CanvasWalkthroughHandle>()} boardId="b" audienceId="u" stops={STOPS} onGround={onGround} onReveal={vi.fn()} />
  </>);
  expect([...document.querySelectorAll(seen.steps[0]!.target!)]).toEqual([screen.getByTestId(marked)]);
});
