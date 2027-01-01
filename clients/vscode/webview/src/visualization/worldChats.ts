/**
 * The chats the World lists, by NAME. A run's agent is named by its run key (`chat:7`), so a list built from agents alone
 * showed people a number; the title comes from the stored chat, and a chat without one is the localized "Untitled chat".
 */
import { useCallback, useEffect, useState } from 'react';
import { onRefresh } from '../bridge/bridgeState';
import { request } from '../bridge/bridgeTransport';
import { runAgentId, runKeyOfAgent } from '../../../src/agentWorld/agentRunKey';

interface NamedAgent { id: string; name?: string }

/** The saved chat an agent runs for; undefined for a sub-agent, a named or an outside agent. */
function chatOfAgent({ id }: NamedAgent): number | undefined {
  const key = runKeyOfAgent(id);
  return key !== undefined && key > 0 ? key : undefined;
}

/** The run key in an id as a view names it (`chat:7`, `child:-2` or `7`); null when it names none. */
export function chatKeyOf(id: string | undefined): number | null {
  const bare = id?.replace(/^(?:chat|child):/, '');
  return bare && /^-?\d+$/.test(bare) ? Number(bare) : null;
}

/** The chats to list: the ones the panel was asked to show (possibly a sub-agent's own run), then every chat with an agent here. */
export function chatKeys(agents: readonly NamedAgent[], ...shown: (number | null)[]): number[] {
  const keys = new Set<number>(shown.filter((key) => key !== null));
  for (const agent of agents) {
    const key = chatOfAgent(agent);
    if (key !== undefined) keys.add(key);
  }
  return [...keys];
}

/** A chat's row for the World's lists. */
export const chatRow = (key: number, watched: number | null, titleOf: (key: number) => string) =>
  ({ id: String(key), title: titleOf(key), watching: key === watched });

/** The same activity, with each chat's own agent called by the chat's title (an agent that said its name keeps it). */
export function nameChatAgents<T extends { agents: readonly NamedAgent[] }>(activity: T, titleOf: (key: number) => string): T {
  return { ...activity, agents: activity.agents.map((agent) => {
    const key = agent.name ? undefined : chatOfAgent(agent);
    return key === undefined ? agent : { ...agent, name: titleOf(key) };
  }) };
}

async function readTitle(key: number): Promise<[number, string]> {
  try {
    const chat = await request<{ title?: string | null } | null>('local.persistence', { method: 'getChat', args: [key] });
    return [key, chat?.title?.trim() ?? ''];
  } catch (error) {
    console.warn('[agent world] a chat could not be read for its title', error);
    return [key, ''];
  }
}

/**
 * The title of each run key. Chats are read when one appears, when `turn` changes (a run started or settled: a chat gets its
 * name on its first answer) and on a host refresh. A sub-agent's run is called by its agent's name.
 */
export function useChatTitles(keys: readonly number[], agents: readonly NamedAgent[], turn: string, untitled: string): (key: number) => string {
  const [titles, setTitles] = useState<ReadonlyMap<number, string>>(() => new Map());
  const [refreshes, setRefreshes] = useState(0);
  useEffect(() => onRefresh(() => setRefreshes((count) => count + 1)), []);
  const saved = keys.filter((key) => key > 0).join(',');
  useEffect(() => {
    if (!saved) return;
    let live = true;
    void Promise.all(saved.split(',').map((key) => readTitle(Number(key)))).then((read) => {
      if (live) setTitles((now) => new Map([...now, ...read.filter(([key, title]) => title || !now.has(key))]));
    });
    return () => { live = false; };
  }, [saved, turn, refreshes]);
  return useCallback((key: number) =>
    (key > 0 ? titles.get(key) : agents.find((agent) => agent.id === runAgentId(key))?.name) || untitled, [titles, agents, untitled]);
}
