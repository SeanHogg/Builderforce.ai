// The VS Code owner ends its authenticated change streams when it closes. Unload
// that page's relays and workers too, including pages in the external browser.
(() => {
  const token = new URLSearchParams(location.hash.slice(1)).get('token');
  if (!token) return;
  const controller = new AbortController();
  const options = { signal: controller.signal, headers: { 'x-bfwc-launch-token': token }, cache: 'no-store' };
  addEventListener('pagehide', () => controller.abort(), { once: true });

  async function followOwner() {
    while (!controller.signal.aborted) {
      try {
        const stream = await fetch('/__bf/changes', options);
        if (!stream.ok || !stream.body) break;
        const reader = stream.body.getReader();
        while (!(await reader.read()).done) { /* the launcher page applies file changes */ }
      } catch {
        if (controller.signal.aborted) return;
      }
      // A transient stream failure is recoverable while the same owner and its
      // token are still live. A replacement on the same port has a new token.
      try {
        const owner = await fetch('/__bf/launch.json', options);
        if (!owner.ok) break;
      } catch { break; }
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    if (!controller.signal.aborted) location.replace('about:blank');
  }
  void followOwner();
})();
