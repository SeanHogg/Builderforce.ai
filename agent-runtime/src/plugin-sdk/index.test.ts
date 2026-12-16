import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as sdk from "./index.js";

const extensionsRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../extensions");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === "node_modules" || entry.name === "dist") return [];
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx|mts|js|mjs)$/.test(entry.name) ? [full] : [];
  });
}

describe("plugin-sdk re-exports for extensions", () => {
  it("regression: extensions reach private workspace packages through the bundled plugin-sdk (2026-12-16)", () => {
    for (const key of ["formatBytes", "isPathInside", "createA2AHttpHandler", "sendA2AMessage"]) {
      expect(typeof (sdk as Record<string, unknown>)[key]).toBe("function");
    }
  });

  it("regression: no extension imports a private @builderforce/* package directly (jiti cannot resolve it when shipped)", () => {
    const bare = /(?:from\s+|import\(\s*|require\(\s*)["']@builderforce\//;
    const offenders = sourceFiles(extensionsRoot).filter((file) => bare.test(readFileSync(file, "utf8")));
    expect(offenders.map((file) => path.relative(extensionsRoot, file))).toEqual([]);
  });
});

describe("plugin-sdk exports", () => {
  it("does not expose runtime modules", () => {
    const forbidden = [
      "chunkMarkdownText",
      "chunkText",
      "resolveTextChunkLimit",
      "hasControlCommand",
      "isControlCommandMessage",
      "shouldComputeCommandAuthorized",
      "shouldHandleTextCommands",
      "buildMentionRegexes",
      "matchesMentionPatterns",
      "resolveStateDir",
      "loadConfig",
      "writeConfigFile",
      "runCommandWithTimeout",
      "enqueueSystemEvent",
      "fetchRemoteMedia",
      "saveMediaBuffer",
      "formatAgentEnvelope",
      "buildPairingReply",
      "resolveAgentRoute",
      "dispatchReplyFromConfig",
      "createReplyDispatcherWithTyping",
      "dispatchReplyWithBufferedBlockDispatcher",
      "resolveCommandAuthorizedFromAuthorizers",
      "monitorSlackProvider",
      "monitorTelegramProvider",
      "monitorIMessageProvider",
      "monitorSignalProvider",
      "sendMessageSlack",
      "sendMessageTelegram",
      "sendMessageIMessage",
      "sendMessageSignal",
      "sendMessageWhatsApp",
      "probeSlack",
      "probeTelegram",
      "probeIMessage",
      "probeSignal",
    ];

    for (const key of forbidden) {
      expect(Object.prototype.hasOwnProperty.call(sdk, key)).toBe(false);
    }
  });
});
