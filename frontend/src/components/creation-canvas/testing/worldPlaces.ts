import { fireEvent, screen, within } from '@testing-library/react';
import type { CreationObjectKind } from '../types';

/**
 * TEST-ONLY: the doors a mounted canvas has in jsdom, which draws no 3D. An object is added from the bar over the World's ground
 * and, with no ground to press, lands at once; a place is opened through the World's search. Needs the real English copy.
 */

/** Adds one object from the bar over the ground. */
export async function addWorldObject(kind: CreationObjectKind): Promise<void> {
  fireEvent.click(await screen.findByTestId('canvas-quick-add'));
  // It opens on the popular ones; Everything lists each object once.
  fireEvent.click(screen.getByTestId('canvas-picker-group-all'));
  fireEvent.click(screen.getByTestId(`canvas-picker-${kind}`));
}

/** Opens the World's search from More, among the view controls, and gives its field. Already open ⇒ it is left open. */
export async function openWorldSearch(): Promise<HTMLElement> {
  const tools = await screen.findByTestId('agent-world-view-tools');
  if (!within(tools).queryByRole('searchbox')) {
    if (!within(tools).queryByTestId('agent-world-more-search')) fireEvent.click(within(tools).getByTestId('agent-world-more').querySelector('summary')!);
    fireEvent.click(await within(tools).findByTestId('agent-world-more-search'));
  }
  return within(tools).getByRole('searchbox');
}

/** The places the World's search lists under exactly this name. */
export async function findWorldPlaces(name: string): Promise<HTMLElement[]> {
  fireEvent.change(await openWorldSearch(), { target: { value: name } });
  return within(screen.getByTestId('agent-world-view-tools').querySelector<HTMLElement>('.aw-search-results')!).queryAllByRole('button', { name });
}

/** The session's own ••• menu over the World: the World bar's Tools, then its last row. Already open ⇒ it is left open. */
export async function openSessionMenu(): Promise<HTMLElement> {
  if (!screen.queryByTestId('canvas-more-menu')) {
    fireEvent.click(await screen.findByTestId('world-tools-button'));
    fireEvent.click(within(screen.getByTestId('world-tools-menu')).getByRole('button', { name: 'More session actions' }));
  }
  return screen.getByTestId('canvas-more-menu');
}

/** Opens who is here from the header's faces, and gives the roster. */
export function openPeople(): HTMLElement {
  fireEvent.click(screen.getByTestId('agent-world-header').querySelector('[data-header-part="people"] button')!);
  return within(screen.getByTestId('canvas-header-people')).getByLabelText('Active collaborators');
}

/** Opens the place with this name; the last one added when several share it. */
export async function openWorldPlace(name: string): Promise<void> {
  const place = (await findWorldPlaces(name)).at(-1);
  if (!place) throw new Error(`No place named "${name}" stands in the World`);
  fireEvent.click(place);
}
