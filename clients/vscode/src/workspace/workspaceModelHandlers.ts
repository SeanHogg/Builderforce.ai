import { hostPageEngines } from "../panels/pageEngineBridge";
import type { BrainInbound, SurfaceHandlerEnv } from "./workspaceSurfaceTypes";

/** What the workspace surface's webview says of the models that run in it, and of their files in the host's cache. `owner`: the surface. Returns whether `msg` was one of these. */
export async function handleModelMessage(msg: BrainInbound, { hooks, respond, post }: SurfaceHandlerEnv, owner: object): Promise<boolean> {
  switch (msg.type) {
    // The webview answering the host's page-engine requests (see pageEngineBridge.ts).
    case "pageEngine.probed":
    case "pageEngine.chunk":
    case "pageEngine.end":
    case "pageEngine.error":
    case "pageEngine.alive":
      hostPageEngines.receive(msg);
      return true;
    case "modelFile.prewarm":
      // A failed or absent host cannot grant permission to start a second engine.
      respond(msg.id, true, await hooks.prewarmModel?.().catch(() => true) ?? true);
      return true;
    // The webview's bfi model store, backed by the host's file cache (hostBfi/modelFileServer.ts).
    case "modelFile.status":
    case "modelFile.open":
    case "modelFile.read":
    case "modelFile.remove":
    case "modelFile.download":
    case "modelFile.support":
    case "modelFile.close":
    case "modelFile.cancel":
      hooks.modelFiles?.handle(msg, {
        respond,
        post,
        owner,
      });
      return true;
    default:
      return false;
  }
}
