/**
 * WHAT AN OPEN BOARD OF THIS PAGE STILL HAS TO SAVE. The canvas saves a moment after an edit (`useBoardAutosave`); who does something to
 * the board from elsewhere on the page, and needs the edit to be there first, has it saved now.
 */

/** Saves now what waits, and answers once every save is done: whether the newest one got through. */
type SaveWaiting = () => Promise<boolean>;

const open = new Map<string, Set<SaveWaiting>>();

/** An open board says how what waits on it is saved. Returns the stop. */
export function offerWaitingSave(boardId: string, save: SaveWaiting): () => void {
  const saves = open.get(boardId) ?? new Set<SaveWaiting>();
  open.set(boardId, saves.add(save));
  return () => {
    saves.delete(save);
    if (!saves.size && open.get(boardId) === saves) open.delete(boardId);
  };
}

/** Settles once nothing of this board waits on this page. Rejects when something could not be saved, which the board itself has said. */
export async function saveWaiting(boardId: string): Promise<void> {
  const saved = await Promise.all([...open.get(boardId) ?? []].map((save) => save()));
  if (saved.includes(false)) throw new Error('board_not_saved');
}
