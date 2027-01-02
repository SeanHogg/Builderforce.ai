// @vitest-environment jsdom
/** regression: the open page reaches the World's stage apart from its own tree, and its query says nothing to the World behind it. */
import { render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { WorldPlaceView } from '@builderforce/knowledge-graph-view';

const state = vi.hoisted(() => ({ query: '' }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(state.query) }));

const { PlaceOverWorldProvider, useOpenPlaceView, usePublishPlaceView, useWorldQuery } = await import('./placeOverWorld');

beforeEach(() => { state.query = ''; });

const view: WorldPlaceView = { key: 'quality', title: 'Quality', pageSlot: () => undefined, onClose: () => undefined };
function Page() { usePublishPlaceView(view); return null; }
function Stage() { return <output>{useOpenPlaceView()?.title ?? 'none'}</output>; }

it('regression: the view is there while its page is mounted, and gone with it', () => {
  const shell = (open: boolean) => <PlaceOverWorldProvider over={open}><Stage />{open && <Page />}</PlaceOverWorldProvider>;
  const { rerender } = render(shell(true));
  expect(screen.getByRole('status')).toHaveTextContent('Quality');
  rerender(shell(false));
  expect(screen.getByRole('status')).toHaveTextContent('none');
});

function World({ behind }: { behind: boolean }) { return <output data-testid={behind ? 'stage' : 'own'}>{useWorldQuery(behind) || 'none'}</output>; }

it('regression: the World goes on with its own last query while a page is over it; a World in the page reads the page\'s', () => {
  const at = (query: string, over: boolean) => {
    state.query = query;
    return <PlaceOverWorldProvider over={over}><World behind /><World behind={false} /></PlaceOverWorldProvider>;
  };
  const { rerender } = render(at('agent=a1', false));
  expect(screen.getByTestId('stage')).toHaveTextContent('agent=a1');
  rerender(at('tab=pm', true));
  expect(screen.getByTestId('stage')).toHaveTextContent('agent=a1');
  expect(screen.getByTestId('own')).toHaveTextContent('tab=pm');
  rerender(at('', false));
  expect(screen.getByTestId('stage')).toHaveTextContent('none');
});

it('regression: a page opened by its own address tells the World behind it nothing', () => {
  state.query = 'tab=pm';
  render(<PlaceOverWorldProvider over><World behind /></PlaceOverWorldProvider>);
  expect(screen.getByTestId('stage')).toHaveTextContent('none');
});
