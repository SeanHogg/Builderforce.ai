import { observeResizeOnAnimationFrame } from './observeResize';

/** What moves an element without changing its size. */
const PLACED_BY: MutationObserverInit = { attributes: true, attributeFilter: ['style', 'class'] };

/**
 * Tells, at most once a frame, that what matches `selector` inside `root` may stand elsewhere: it appeared or went, it was moved by
 * its own or `root`'s style (a drag), or it, `root` or one of `also` changed size. Returns the function that stops it.
 */
export function followElements(root: Element, selector: string, onChange: () => void, also: readonly Element[] = []): () => void {
  let followed: Element[] = [];
  let stopSizes = (): void => undefined;
  let frame: number | null = null;
  const moves = new MutationObserver(() => {
    frame ??= requestAnimationFrame(() => { frame = null; onChange(); });
  });
  const follow = (elements: Element[]) => {
    followed = elements;
    stopSizes();
    moves.disconnect();
    for (const element of [root, ...elements]) moves.observe(element, PLACED_BY);
    stopSizes = observeResizeOnAnimationFrame([root, ...elements, ...also], onChange);
  };
  const matches = () => [...root.querySelectorAll(selector)];
  const arrivals = new MutationObserver(() => {
    const now = matches();
    if (now.length === followed.length && now.every((element, at) => element === followed[at])) return;
    follow(now);
    onChange();
  });
  arrivals.observe(root, { childList: true, subtree: true });
  follow(matches());
  return () => {
    if (frame !== null) cancelAnimationFrame(frame);
    arrivals.disconnect();
    moves.disconnect();
    stopSizes();
  };
}
