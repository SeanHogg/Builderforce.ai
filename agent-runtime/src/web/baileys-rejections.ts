import { formatUncaughtError } from "../infra/errors.js";
import { registerUnhandledRejectionHandler } from "../infra/unhandled-rejections.js";
import { logWarn } from "../logger.js";
import { getStatusCode } from "./disconnect-status.js";

/**
 * Baileys' "Timed Out" (408), "Connection Closed" (428) and an error answer of the server (500, which is also what
 * Baileys gives an error it names no status for). Its other failures are not known to be harmless.
 */
const FAILED_REQUEST_STATUSES = new Set([408, 428, 500]);

/** The code that created `err`: its first stack frame outside Node and the Boom constructor. */
function originFrame(err: Error): string | undefined {
  return (err.stack ?? "")
    .split("\n")
    .filter((line) => /^\s+at /.test(line))
    .map((line) => line.replaceAll("\\", "/"))
    .find((line) => !line.includes("node:") && !line.includes("/node_modules/@hapi/boom/"));
}

/**
 * Whether `reason` is a request of Baileys itself that got no answer, an error, or lost its connection.
 *
 * Baileys starts some requests from event handlers nobody awaits (the group list after a "dirty" notice, for one) and
 * since 7.0.0 a failure there rejects. The socket reports its own state through `connection.update`, so such a
 * rejection needs no action. The origin has to be Baileys: the same status from other code is a real failure.
 */
export function isFailedBaileysRequest(reason: unknown): boolean {
  if (!(reason instanceof Error) || (reason as { isBoom?: unknown }).isBoom !== true) {
    return false;
  }
  const status = getStatusCode(reason);
  return (
    status !== undefined &&
    FAILED_REQUEST_STATUSES.has(status) &&
    (originFrame(reason)?.includes("/node_modules/@whiskeysockets/baileys/") ?? false)
  );
}

function reportFailedBaileysRequest(reason: unknown): boolean {
  if (!isFailedBaileysRequest(reason)) {
    return false;
  }
  logWarn(`web: a WhatsApp request failed (continuing): ${formatUncaughtError(reason)}`);
  return true;
}

/** Keeps a failed Baileys request from ending the process. Safe to call for every socket: it registers one handler. */
export function tolerateFailedBaileysRequests(): void {
  registerUnhandledRejectionHandler(reportFailedBaileysRequest);
}
