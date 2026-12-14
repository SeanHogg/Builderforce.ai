export function shouldFocusChanges(liveWrites: number, reviewing: boolean, pinned: boolean): boolean {
  return liveWrites > 0 && !reviewing && !pinned;
}
