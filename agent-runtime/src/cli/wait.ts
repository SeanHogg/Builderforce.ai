export function waitForever() {
  // The promise never settles, so the caller waits for as long as the process runs. Neither it
  // nor the unref'ed interval keeps the event loop alive: something else (a server, a socket) must.
  const interval = setInterval(() => {}, 1_000_000);
  interval.unref();
  return new Promise<void>(() => {
    /* never resolve */
  });
}
