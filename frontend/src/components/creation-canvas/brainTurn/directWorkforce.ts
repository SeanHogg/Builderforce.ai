/**
 * What the Brain (the coordinator) is told after an `@agent` request was handed to the app's own workforce agents. The
 * handing-over itself is the one shared control, `directMentionedAgents` (`lib/workforce/workforceAgentControl`), which
 * the chat send path (`runCanvasGroupTurn`) and the room's Steer both use; the agents then answer in Chat under their own
 * names (`useWorkforceChat`).
 */
import type { DirectedWorkforceAgent } from '@/lib/workforce/workforceAgentControl';

/** The request, as the Brain is asked it once the named workforce agents have it. */
export function directedPrompt(request: string, directed: readonly DirectedWorkforceAgent[]): string {
  const lines = directed.map((entry) => {
    if (!entry.ok) return `- ${entry.agentId}: not assigned (${entry.reason})`;
    return entry.mode === 'steer' ? `- ${entry.agentId}: busy; takes it after its current work` : `- ${entry.agentId}: assigned`;
  });
  return `${request}\n\nThe app's workforce agents this request names were handed it directly, through the workforce:\n${lines.join('\n')}\n\nThey report back in this chat under their own names. Do not hand this request to them again and do not answer for them. Acknowledge briefly as the coordinator; say why an agent was not assigned when one was not; change the canvas only if the request asks for it.`;
}
