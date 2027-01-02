/**
 * WHO ANSWERS an addressed message: one of the workspace's agents, or a built-in seat (`seat:finance`).
 *
 * A seat the workspace has its own agent in answers as that agent. One nobody fills yet answers from the persona its agent would
 * be created with (`seatPersona`), and has no runtime to hand repository work to. Who may ask is decided by the caller.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { buildAgentInference, resolveWorkforceModel, WORKFORCE_MODEL_REF_PREFIX, type ResolvedWorkforceModel } from '../agent/agentPrompt';
import { agentRefsOfTenant } from '../canvas/agents/seatedAgents';
import { seatPersona } from '../canvas/agents/seatPersona';
import { isSeatAgentRef } from '../canvas/agents/sessionAgentIdentity';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { resolveAgentDisplayName } from './agentDisplayNames';

/** What is read of the workspace to know who answers. */
export interface ReplyingAgentPort {
  /** The persona, knowledge and base model of one of the workspace's agents; null when it has none. */
  agent(ref: string, query: string): Promise<Pick<ResolvedWorkforceModel, 'directives' | 'baseModel' | 'execParams'> | null>;
  /** The ref a seat's agent is listed under: its own row, or the seat while nobody fills it. */
  listedRef(seatRef: string): Promise<string>;
  /** What one of the workspace's agents is called now. */
  nameOf(ref: string): Promise<string>;
}

export interface ReplyingAgent {
  /** What its tool calls are made as. */
  actsAs: string;
  name: string;
  /** Its persona, as the system prompt opens with it. */
  directives: string;
  baseModel: string | null;
  temperature?: number;
  /** Whether there is an agent behind it that can work in a runtime of its own. */
  hasRuntime: boolean;
}

export const replyingAgentPort = (db: Db, env: Env, tenantId: number): ReplyingAgentPort => ({
  agent: (ref, query) => resolveWorkforceModel(env, tenantId, WORKFORCE_MODEL_REF_PREFIX + ref, query),
  listedRef: async (seatRef) => (await agentRefsOfTenant(db, env, tenantId)).shown(seatRef),
  nameOf: (ref) => resolveAgentDisplayName(db, tenantId, ref),
});

/** A read that fails is reported, and the answer goes on without what it would have said. */
const orElse = <T>(operation: string, read: Promise<T>, fallback: T): Promise<T> => read.catch((error: unknown) => {
  reportCaughtError(error, { source: 'application/brain/replyingAgent.ts', operation });
  return fallback;
});

/** Who answers as `agentRef`, or null when it is spelled as a seat and names none of the catalog. */
export async function resolveReplyingAgent(port: ReplyingAgentPort, input: { agentRef: string; agentName?: string }, query: string): Promise<ReplyingAgent | null> {
  const seat = isSeatAgentRef(input.agentRef) ? seatPersona(input.agentRef) : undefined;
  if (seat === null) return null;
  const actsAs = seat ? await orElse('listedRef', port.listedRef(input.agentRef), input.agentRef) : input.agentRef;
  if (seat && isSeatAgentRef(actsAs)) {
    const { systemPrompt, execParams } = buildAgentInference(seat);
    return { actsAs, name: seat.name, directives: systemPrompt, baseModel: null, temperature: execParams.temperature, hasRuntime: false };
  }
  const [model, name] = await Promise.all([
    orElse('agent', port.agent(actsAs, query), null),
    seat ? orElse('nameOf', port.nameOf(actsAs), seat.name) : input.agentName?.trim() || 'the agent',
  ]);
  return {
    actsAs, name,
    directives: model?.directives || `You are ${name}, a member of this team's chat.`,
    baseModel: model?.baseModel ?? null,
    temperature: model?.execParams?.temperature,
    hasRuntime: true,
  };
}
