/**
 * Giving an agent a job in a session in one step: what the chat's agent menu, the `/assign` command and "Create and assign" do.
 *
 * It starts from the same new duty the Agents tab does (it may look, and asks before each change), and never writes over what is
 * already saved for the agent there: the API refuses a save for a new agent when it is not one.
 */
import { ApiRequestError } from '@/lib/apiClient';
import type { SessionAgent } from '@/lib/sessionAgentsApi';
import { dutyOf, dutyToSave } from './agentDuty';
import { readSessionAgents, saveSessionAgent } from './sessionAssignments';
import type { SessionAgentOption } from './sessionAgentRoster';

export interface AssignedAgent {
  /** Its assignment; absent when it has one under a name this tab does not know it by yet. */
  agent?: SessionAgent;
  /** It had a job here before: nothing was written. */
  already: boolean;
}

/** Assign `option` to the session. Rejects with the API's reason. */
export async function assignSessionAgent(sessionId: string, option: SessionAgentOption, instructions = ''): Promise<AssignedAgent> {
  const saved = async () => (await readSessionAgents(sessionId)).find(({ agentRef }) => agentRef === option.ref);
  // Read now, not from the last poll: another person may have described its work since.
  const existing = await saved();
  if (existing) return { agent: existing, already: true };
  try {
    return { agent: await saveSessionAgent(sessionId, { ...dutyToSave(option, { ...dutyOf(undefined), instructions }), onlyIfNew: true }), already: false };
  } catch (error) {
    // error-logging: an expected answer, not a failure: another person assigned it between the read and the save.
    if (!(error instanceof ApiRequestError) || error.code !== 'already_assigned') throw error;
    const agent = await saved();
    return { ...(agent ? { agent } : {}), already: true };
  }
}
