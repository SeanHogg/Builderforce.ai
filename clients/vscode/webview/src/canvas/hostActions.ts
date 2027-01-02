/**
 * The VS Code implementation of the canvas HOST PORT (`@/lib/canvasHost`).
 *
 * Everything here is something only the editor can do: read the active file, the
 * current selection, the problems list, the workspace repository or terminal
 * output; reveal a file; decide what an in-app route means. The canvas asks for
 * them through the port and renders whatever the host offers, so adding an action
 * is a change in ONE place — the host's capture switch — with no matching change
 * on the web.
 *
 * The captures themselves run in the extension host (only it can touch the
 * workspace); this side is a typed request/response wrapper.
 */

import {
  registerCanvasHost,
  type CanvasHost,
  type CanvasHostAction,
  type CanvasHostCapture,
  type CanvasHostRange,
} from '@/lib/canvasHost';
import type { NotebookKernel } from '@/lib/canvasNotebook';
import type { NotebookKernelReply, NotebookKernelRequest } from '@builderforce/creation-canvas-contract';
import { sessionChatAsked } from '@/lib/canvas/sessionChatAsked';
import { listPendingDrafts, reportStudioFailure } from '@/lib/pendingWork';
import { sessionOfPath } from '../../../src/panels/canvasPath';
import { getToken, post, request, type LabelBundle } from '../bridge/vscodeBridge';

/**
 * The capture actions offered in the session bar, in display order. `id` is the
 * contract with the host's `canvas.capture` handler; `labelKey` indexes the
 * host's localized bundle (it translates through `vscode.l10n`, so these strings
 * live in the extension's catalog rather than a web one).
 */
const CAPTURE_ACTIONS: ReadonlyArray<{ id: string; labelKey: string; icon: string }> = [
  { id: 'file', labelKey: 'canvas.addFile', icon: '⎘' },
  { id: 'selection', labelKey: 'canvas.addSelection', icon: '⌗' },
  { id: 'diagnostics', labelKey: 'canvas.addProblems', icon: '⚠' },
  { id: 'repository', labelKey: 'canvas.addRepository', icon: '⑂' },
  { id: 'terminal', labelKey: 'canvas.addTerminal', icon: '›_' },
  { id: 'preview', labelKey: 'canvas.addPreview', icon: '◱' },
];

/**
 * The canvas notebook's kernel in this webview (UX-G019). The web's kernel Worker cannot start
 * here (its URL is cross-origin to `vscode-webview://`, and a blob worker would need
 * `'unsafe-eval'` on the page), so each cell crosses the bridge and the extension host runs the
 * SAME program, sandboxed and terminated at the budget (`src/notebook/hostNotebookKernel.ts`).
 */
const hostNotebookKernel: NotebookKernel = {
  run: (cell: NotebookKernelRequest, timeoutMs: number) =>
    request<NotebookKernelReply>('notebook.run', { source: cell.source, frame: cell.frame, timeoutMs }),
};

/** Ask the host to perform a capture. Resolves null when the user cancelled. */
async function capture(id: string): Promise<CanvasHostCapture | null> {
  const result = await request<CanvasHostCapture | null>('canvas.capture', { action: id });
  return result ?? null;
}

/**
 * Signed out the host opens only the sessions this device has, and only this page knows which those are. The session may open in
 * another tab, which cannot see that its chat was asked for here, so that is said too.
 */
function navigate(path: string): void {
  const session = sessionOfPath(path);
  const asked = { path, ...(session !== undefined && session === sessionChatAsked() && { chat: true }) };
  if (session === undefined || getToken()) { post('canvas.navigate', asked); return; }
  void listPendingDrafts().then((drafts) => drafts.some(({ sessionId }) => sessionId === session), (error: unknown) => {
    void reportStudioFailure('hostActions.navigate', error);
    return false;
  }).then((onDevice) => post('canvas.navigate', { ...asked, onDevice }));
}

/**
 * Install the editor host so `<CanvasHostActions>` becomes visible and every
 * navigation/link routes through VS Code. Called once, before React mounts.
 */
export function installCanvasHost(
  labels: LabelBundle,
  webOrigin: string,
  hostVersion: string | null,
): void {
  const actions: CanvasHostAction[] = CAPTURE_ACTIONS.map(({ id, labelKey, icon }) => ({
    id,
    label: labels[labelKey] ?? labelKey,
    icon,
    run: () => capture(id),
  }));

  const host: CanvasHost = {
    surface: 'vscode',
    hostVersion,
    actions,
    openFile: (path: string, range?: CanvasHostRange) => post('canvas.openFile', { path, range }),
    // The host decides what a route means here: another Canvas panel, the sign-in
    // command, or the external browser. The webview must never navigate its own
    // document — that blanks the panel with no way back.
    navigate,
    webOrigin,
    // The ONNX runtime is deliberately NOT in the VSIX (see the `bf-drop-wasm`
    // plugin). It is served from the BuilderForce origin and fetched the first
    // time someone clones a voice, so the package stays small.
    wasmBaseUrl: `${webOrigin}/ort/`,
    notebookKernel: hostNotebookKernel,
  };
  registerCanvasHost(host);
}
