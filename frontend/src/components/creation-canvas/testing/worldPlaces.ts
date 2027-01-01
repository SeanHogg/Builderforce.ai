import { fireEvent, screen, within } from '@testing-library/react';
import type { CreationObjectKind } from '../types';

/**
 * TEST-ONLY: the doors a mounted canvas has in jsdom, which draws no 3D. An object is added from the bar over the World's ground
 * and, with no ground to press, lands at once; a place is opened through the World's search. Needs the real English copy.
 */

/** Adds one object from the bar over the ground. */
export async function addWorldObject(kind: CreationObjectKind): Promise<void> {
  fireEvent.click(await screen.findByTestId('canvas-quick-add'));
  fireEvent.click(screen.getByTestId(`canvas-picker-${kind}`));
}

/** The places the World's search lists under exactly this name. It opens from More, among the view controls. */
export async function findWorldPlaces(name: string): Promise<HTMLElement[]> {
  const tools = await screen.findByTestId('agent-world-view-tools');
  if (!within(tools).queryByRole('searchbox')) {
    if (!within(tools).queryByTestId('agent-world-more-search')) fireEvent.click(within(tools).getByTestId('agent-world-more').querySelector('summary')!);
    fireEvent.click(await within(tools).findByTestId('agent-world-more-search'));
  }
  fireEvent.change(within(tools).getByRole('searchbox'), { target: { value: name } });
  return within(tools.querySelector<HTMLElement>('.aw-search-results')!).queryAllByRole('button', { name });
}

/** Opens the place with this name; the last one added when several share it. */
export async function openWorldPlace(name: string): Promise<void> {
  const place = (await findWorldPlaces(name)).at(-1);
  if (!place) throw new Error(`No place named "${name}" stands in the World`);
  fireEvent.click(place);
}
