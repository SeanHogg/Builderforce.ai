/**
 * The model slices of the webview↔host vocabulary (`../bridgeProtocol.ts` re-exports every name
 * here, so callers import from there): the model-file frames, the Model Studio panel's messages,
 * and the Model Studio's HOST → WEBVIEW role frame.
 */

/**
 * The model-file frames (`pageEngineBridgeProtocol.ts`): the webview's `bfi` model store
 * is a view of the extension host's file cache — the ONE copy of a model in the editor.
 */
export const MODEL_FILE_HOST_MESSAGES = [
  'modelFile.status',
  'modelFile.open',
  'modelFile.read',
  'modelFile.remove',
  'modelFile.download',
  'modelFile.support',
  'modelFile.prewarm',
  'modelFile.close',
  'modelFile.cancel',
] as const;

/**
 * The Model Studio panel (`panels/modelStudioPanel.ts`, OWN-G008): the Teach recordings as dataset
 * rows (request → `DatasetRow[]`), and a save of what the Studio downloads (request `{ filename, base64 }`
 * → `{ saved }`) — a webview cannot write a file. A large artifact is saved STREAMED instead:
 * `saveFileOpen { filename }` → `{ sessionId }` (or `{ saved: false }` when cancelled), then
 * `saveFileChunk { sessionId, base64 }` per chunk, then `saveFileClose { sessionId, abort? }` → `{ saved }`.
 * A multi-file export picks ONE folder: `saveFolderOpen` → `{ folderId }` (or `{ cancelled: true }`),
 * then `saveFolderFile { folderId, path }` → `{ sessionId }` per file (streamed as above), and on a
 * failure `saveFolderDiscard { folderId }` removes what the export created; once the last file
 * committed, `saveFolderClose { folderId }` marks the export complete (the panel closing keeps it).
 *
 * A held-out evaluation of a GGUF / base+LoRA artifact only the host's native engine can run:
 * `localEval { request }` (a `StudioLocalEvalRequest`, `@builderforce/model-studio`) → the
 * evaluator's `StudioLocalEvalOutcome` — refusals are DATA in the outcome (`ok: false`), not
 * bridge errors. The panel binds the evaluator once at activation (`hostBfi/localEvaluatorHost.ts`).
 */
export const MODEL_STUDIO_HOST_MESSAGES = [
  'modelStudio.teachRows',
  'modelStudio.coach',
  'modelStudio.localEval',
  'modelStudio.saveFile',
  'modelStudio.saveFileOpen',
  'modelStudio.saveFileChunk',
  'modelStudio.saveFileClose',
  'modelStudio.saveFolderOpen',
  'modelStudio.saveFolderFile',
  'modelStudio.saveFolderDiscard',
  'modelStudio.saveFolderClose',
] as const;

/**
 * HOST → WEBVIEW: the person's role in the active workspace, for the Studio's role gates. The
 * panel posts `init` at once (never waiting on the network) and this frame when the role read
 * resolves, and again after a workspace switch. `tenantRole` absent = UNKNOWN, which leaves every
 * gated action enabled (the server's refusal still says why).
 */
export const MODEL_STUDIO_ROLE_FRAME = 'modelStudio.role' as const;

export interface ModelStudioRoleFrame {
  type: typeof MODEL_STUDIO_ROLE_FRAME;
  tenantRole?: string;
}
