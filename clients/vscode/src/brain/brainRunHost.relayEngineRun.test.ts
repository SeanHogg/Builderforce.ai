/**
 * `relayEngineRun` / `broadcast`: how a run that is NOT the Brain's own loop (a local ACP agent answering in a chat) reaches the
 * panels. The host subscribes the chat's run cell so attached panels get `run.sync` frames, and hands back the broadcast the
 * runner announces tools/settle/failure through.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({
  EventEmitter: class { event = () => ({ dispose() {} }); fire(): void {} dispose(): void {} },
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d+)\}/g, (_m, i: string) => String(args[Number(i)])) },
}));

import { resetBrainRunStore, startEngineRun, type BrainStreamFn } from "@seanhogg/builderforce-brain-embedded";
import { fakeGateway } from "../../harness/fakeGateway";
import { createBrainRunHost, type BrainRunHostPorts, type RunHostMessage } from "./brainRunHost";
import { transientRunPersistence } from "../native/nativeRunStream";

function ports(): BrainRunHostPorts {
  const gateway = fakeGateway([{ text: "unused" }]);
  return {
    tools: async () => [],
    workspaceRoot: () => "/workspace",
    stream: async () => gateway.stream as unknown as BrainStreamFn,
    persistence: transientRunPersistence(),
    evermind: () => undefined,
    labels: { blockedByPolicy: (r) => `blocked: ${r}` },
  };
}

function sink(): { post: (m: RunHostMessage) => void; frames: RunHostMessage[] } {
  const frames: RunHostMessage[] = [];
  return { post: (m) => frames.push(m), frames };
}

const syncs = (frames: RunHostMessage[], chatId: number) => frames.filter((f) => f.type === "run.sync" && f.chatId === chatId);

beforeEach(() => {
  resetBrainRunStore();
});

describe("relayEngineRun", () => {
  it("relays an engine run's store changes to an attached panel as run.sync", async () => {
    const chatId = 7101;
    const host = createBrainRunHost(ports());
    const s = sink();
    host.attach(s);
    host.relayEngineRun(chatId);
    await startEngineRun(chatId, async (control) => { control.text("hello"); });
    expect(syncs(s.frames, chatId).length).toBeGreaterThan(0);
  });

  it("broadcast reaches every attached panel", () => {
    const host = createBrainRunHost(ports());
    const a = sink();
    const b = sink();
    host.attach(a);
    host.attach(b);
    host.relayEngineRun(7102).broadcast({ type: "run.settled", chatId: 7102 });
    expect(a.frames).toContainEqual({ type: "run.settled", chatId: 7102 });
    expect(b.frames).toContainEqual({ type: "run.settled", chatId: 7102 });
  });

  it("release stops relaying that chat's later changes", async () => {
    const chatId = 7103;
    const host = createBrainRunHost(ports());
    const s = sink();
    host.attach(s);
    const relay = host.relayEngineRun(chatId);
    await startEngineRun(chatId, async () => undefined);
    relay.release();
    const before = syncs(s.frames, chatId).length;
    await startEngineRun(chatId, async (control) => { control.text("more"); });
    expect(syncs(s.frames, chatId)).toHaveLength(before);
  });

  it("regression: the host's own broadcast is the same function the relay hands out", () => {
    const host = createBrainRunHost(ports());
    expect(host.relayEngineRun(7104).broadcast).toBe(host.broadcast);
  });
});
