/** Going to and fro between windows reads what is on the page again at most this often. */
const APART_MS = 10_000;

/**
 * What a store of the page reads again when the window is back, once for everybody who follows it. `begun`: it is being read now, for
 * whatever reason, so the next return may wait. `follow`: somebody shows it; returns the stop.
 */
export function readOnReturn(read: () => void): { begun(): void; follow(): () => void } {
  let readAt = 0;
  let followers = 0;
  const back = (): void => { if (Date.now() - readAt >= APART_MS) read(); };
  return {
    begun: () => { readAt = Date.now(); },
    follow: () => {
      if (followers++ === 0) window.addEventListener('focus', back);
      return () => { if (--followers === 0) window.removeEventListener('focus', back); };
    },
  };
}
