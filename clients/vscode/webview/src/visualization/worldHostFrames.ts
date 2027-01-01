/** What the editor's World asks of its host and tells it, over the bridge. */
import { useEffect, useState } from 'react';
import { canHoldRun } from '@seanhogg/builderforce-brain-embedded';
import type { ChatRef, RailSnapshot } from '../../../src/chatRail/railProtocol';
import type { PendingChangeSet } from '../../../src/git/gitChangeModel';
import { runKeyOfAgent } from '../../../src/agentWorld/agentRunKey';
import {
  AGENT_WORLD_CONNECT, AGENT_WORLD_GO, worldGoPlace, AGENT_WORLD_LIBRARY, AGENT_WORLD_PROJECTS,
  AGENT_WORLD_SELECT_PROJECT, type AgentWorldLibraryAction, type AgentWorldProject, type AgentWorldProjectsReply,
} from '../../../src/panels/agentWorldFrames';
import { getPendingChanges, onPendingChanges } from '../bridge/bridgeState';
import { post, request } from '../bridge/bridgeTransport';

export const chatFileReader = {
  async chatChangedFiles(chatId: ChatRef) {
    return (await request<RailSnapshot>('local.chatRail', { action: 'read', chatId })).chatChangedFiles ?? null;
  },
};

/** The workspace's projects for the shell's switcher, refreshed on project change (`agentWorld.projects`). */
export function useWorldProjects(projectId: number | undefined, tenantId: number | undefined): readonly AgentWorldProject[] | undefined {
  const [projects, setProjects] = useState<readonly AgentWorldProject[]>();
  useEffect(() => {
    let live = true;
    setProjects(undefined);
    request<AgentWorldProjectsReply>(AGENT_WORLD_PROJECTS)
      .then((reply) => { if (live) setProjects(reply.projects); })
      .catch((error) => {
        if (live) setProjects([]);
        console.warn('[agent world] the projects could not be listed', error);
      });
    return () => { live = false; };
  }, [projectId, tenantId]);
  return projects;
}

export const onProject = (id: string) => post(AGENT_WORLD_SELECT_PROJECT, { id });
export const onLibrary = (action: AgentWorldLibraryAction) => post(AGENT_WORLD_LIBRARY, { action });
export const onConnect = (id: string) => post(AGENT_WORLD_CONNECT, { id });
/** The world's Pause / Resume chip: the same `run.pause` the composer posts, keyed by the run its agent names. */
export const onPause = (agentId: string, paused: boolean) => {
  const chatId = runKeyOfAgent(agentId);
  if (chatId !== undefined) post('run.pause', { chatId, paused });
};
/**
 * Only an agent whose run the host can hold: one that names a run of this editor (a chat or one of its sub-agents) AND whose mirrored
 * snapshot says the kernel runs it (`canHoldRun`): a local ACP agent's turn, a named or a workforce agent cannot be held.
 */
export const canPause = (agentId: string) => canHoldRun(runKeyOfAgent(agentId) ?? null);
export const onGo = (target: string): boolean => {
  if (!worldGoPlace(target)) return false;
  post(AGENT_WORLD_GO, { target });
  return true;
};

export function useHostPendingChanges(hostValue: PendingChangeSet | null | undefined): PendingChangeSet | null {
  const [host, setHost] = useState<PendingChangeSet | null>(hostValue ?? null);
  useEffect(() => { if (hostValue !== undefined) setHost(hostValue); }, [hostValue]);
  useEffect(() => {
    const current = getPendingChanges();
    if (current) setHost(current);
    return onPendingChanges((next) => { if (next) setHost(next); });
  }, []);
  return host;
}
