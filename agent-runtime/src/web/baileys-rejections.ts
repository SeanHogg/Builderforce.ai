import { formatUncaughtError } from "../infra/errors.js";
import { registerUnhandledRejectionHandler } from "../infra/unhandled-rejections.js";
import { logWarn } from "../logger.js";
import { getStatusCode } from "./disconnect-status.js";

/** Baileys' "Timed Out" (408) and "Connection Closed" (428). Its other failures are not known to be harmless. */
const LOST_REQUEST_STATUSES = new Set([408, 428]);

/** The code that created `err`: its first stack frame outside Node and the Boom constructor. */
function originFrame(err: Error): string | undefined {
  return (err.stack ?? "")
    .split("\n")
    .filter((line) => /^\s+at /.test(line))
    .map((line) => line.replaceAll("\\", "/"))
    .find((line) => !line.includes("node:") && !line.includes("/node_modules/@hapi/boom/"));
}

/**
 * Whether `reason` is a request of Baileys itself that got no answer or lost its connection.
 *
 * Baileys starts some requests from event handlers nobody awaits (the group list after a "dirty" notice, for one) and
 * since 7.0.0 a timeout there rejects. The socket reports its own state through `connection.update`, so such a
 * rejection needs no action. The origin has to be Baileys: the same status from other code is a real failure.
 */
export function isLostBaileysRequest(reason: unknown): boolean {
  if (!(reason instanceof Error) || (reason as { isBoom?: unknown }).isBoom !== true) {
    return false;
  }
  const status = getStatusCode(reason);
  return (
    status !== undefined &&
    LOST_REQUEST_STATUSES.has(status) &&
    (originFrame(reason)?.includes("/node_modules/@whiskeysockets/baileys/") ?? false)
  );
}

function reportLostBaileysRequest(reason: unknown): boolean {
  if (!isLostBaileysRequest(reason)) {
    return false;
  }
  logWarn(`web: a WhatsApp request failed (continuing): ${formatUncaughtError(reason)}`);
  return true;
}

/** Keeps a lost Baileys request from ending the process. Safe to call for every socket: it registers one handler. */
export function tolerateLostBaileysRequests(): void {
  registerUnhandledRejectionHandler(reportLostBaileysRequest);
}
