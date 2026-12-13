/**
 * Test setup for the extension's vitest run: the webview's bridge (`webview/src/bridge/bridgeTransport.ts`) calls
 * `acquireVsCodeApi()` at module load, so any suite that reaches it, however transitively, failed at load with
 * "acquireVsCodeApi is not defined". One inert handle here covers them all. A suite that needs to observe posts still
 * installs its own before importing the bridge (it overwrites this), and one that mocks the bridge never reaches it.
 */
const host = globalThis as { acquireVsCodeApi?: () => unknown };
host.acquireVsCodeApi ??= () => ({ postMessage: () => undefined, getState: () => undefined, setState: () => undefined });
