import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { CreationObjectKind } from '../types';

/**
 * TEST-ONLY: the doors a mounted canvas has in jsdom, which draws no 3D. An object is added from the bar over the World's ground
 * and, with no ground to press, lands at once; a place is opened through the World's header search. Needs the real English copy.
 */

/** Adds one object from the bar over the ground. */
export async function addWorldObject(kind: CreationObjectKind): Promise<void> {
  fireEvent.click(await screen.findByTestId('canvas-quick-add'));
  fireEvent.click(screen.getByTestId(`canvas-picker-${kind}`));
}

/** The places the header search lists under exactly this name. */
export async function findWorldPlaces(name: string): Promise<HTMLElement[]> {
  const tools = await waitFor(() => {
    const host = screen.queryByTestId('agent-world-header-tools') ?? screen.getByTestId('agent-world-surface');
    if (!within(host).queryByRole('searchbox')) within(host).getByRole('button', { name: 'Search' });
    return host;
  });
  if (!within(tools).queryByRole('searchbox')) fireEvent.click(within(tools).getByRole('button', { name: 'Search' }));
  fireEvent.change(within(tools).getByRole('searchbox'), { target: { value: name } });
  return within(tools.querySelector<HTMLElement>('.aw-search-results')!).queryAllByRole('button', { name });
}

/** Opens the place with this name; the last one added when several share it. */
export async function openWorldPlace(name: string): Promise<void> {
  const place = (await findWorldPlaces(name)).at(-1);
  if (!place) throw new Error(`No place named "${name}" stands in the World`);
  fireEvent.click(place);
}
