/**
 * The shared harness of the Brain run host's tests: scripted gateway ports, a recording tool, a chat-id source, a start helper
 * and a recording sink. One copy, imported by every `brainRunHost*.test.ts` that needs a real run on the real loop.
 */

import type { BrainStreamFn } from "@seanhogg/builderforce-brain-embedded";
import { fakeGateway, type GatewayScript } from "../../harness/fakeGateway";
import type { ToolDef } from "../tools/fileTools";
import type { createBrainRunHost, BrainRunHostPorts, RunHostMessage } from "./brainRunHost";
import { hostRunPorts } from "./brainRunHostBasePorts";

export function toolDef(name: string, opts: { mutating?: boolean; remote?: boolean; result?: unknown } = {}): ToolDef & { calls: unknown[] } {
  const calls: unknown[] = [];
  return {
    name,
    description: `${name} test tool`,
    parameters: { type: "object", properties: {} },
    mutating: opts.mutating ?? false,
    ...(opts.remote ? { remote: true } : {}),
    calls,
    async execute(args) {
      calls.push(args);
      return JSON.stringify(opts.result ?? { ok: true, content: "hello" });
    },
  };
}

let nextChatId = 5000;
export const freshChatId = (): number => (nextChatId += 1);

/** The host's base ports (`brainRunHostBasePorts.ts`) over a scripted gateway. */
export function ports(
  over: Partial<Omit<BrainRunHostPorts, "tools">> & { script: GatewayScript; tools?: ToolDef[]; delegation?: boolean },
): BrainRunHostPorts {
  const { script, ...rest } = over;
  const gateway = fakeGateway(script);
  return hostRunPorts({ stream: async () => gateway.stream as unknown as BrainStreamFn, ...rest });
}

export function start(chatId: number, host: ReturnType<typeof createBrainRunHost>, over: Partial<Parameters<typeof host.start>[0]> = {}) {
  return host.start({
    chatId,
    systemPrompt: "You are the BuilderForce IDE agent.",
    userTurn: "what does this project do?",
    autoApprove: true,
    evermind: false,
    ...over,
  });
}

/** A sink that records every frame, like a panel would. */
export function sink(): { post: (m: RunHostMessage) => void; frames: RunHostMessage[] } {
  const frames: RunHostMessage[] = [];
  return { post: (m) => frames.push(m), frames };
}
