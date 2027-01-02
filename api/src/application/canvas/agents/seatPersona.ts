/**
 * WHO A BUILT-IN SEAT IS while the workspace has no agent of its own in it: the name the team roster lists it by, with the
 * persona its agent is created with (`BUILTIN_AGENTS`), so the seat speaks the same before and after one fills it.
 */
import { builtinAgentOf } from '@builderforce/agent-world/identity';
import type { AgentDescriptor } from '../../agent/agentPrompt';
import { BUILTIN_AGENTS } from '../../agent/provisionBuiltinAgents';
import { isSessionAgentRef } from './sessionAgentIdentity';

/** The persona of the seat `ref` names, or null when no built-in agent sits there (a domain the platform itself keeps included). */
export function seatPersona(ref: string): AgentDescriptor | null {
  if (!isSessionAgentRef('builtin', ref)) return null;
  const agent = builtinAgentOf(ref);
  const seed = BUILTIN_AGENTS.find(({ kind }) => kind === agent?.kind);
  return seed ? { name: agent?.seat ?? seed.name, title: seed.title, bio: seed.bio, skills: seed.skills } : null;
}
