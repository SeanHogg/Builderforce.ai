import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui';
import { useDockedBrain } from '@/lib/brain/dockedBrain';
import { mentionTokens } from '@/lib/canvas/agentMentions';
import type { SessionAgentOption } from '@/lib/sessionAgents/sessionAgentRoster';
import type { SessionAppRuntime } from '@/lib/sessionAgents/sessionRuntime';
import { useHostWorldPorts } from '../hostWorld/hostWorldContext';
import { useTakesChatTasks } from './useTakesChatTasks';

/** "Give it a task", in the session's chat. Nothing where there is no chat, or where a task written there would not reach the agent. */
export function AgentTaskButton({ option, app }: { option: SessionAgentOption; app: SessionAppRuntime }) {
  const t = useTranslations('sessionAgents');
  /** The session's chat, where a task is written to the agent by name: the page's Brain, or its host's chat. */
  const chat = useDockedBrain();
  const host = useHostWorldPorts();
  const takesTasks = useTakesChatTasks(option, app);
  if (!chat || !takesTasks) return null;
  /** The task is the person's to write: the chat opens with the agent named, and a host's chat has the agent join it. */
  const giveTask = () => {
    const named = `${mentionTokens([option])} `;
    if (host) host.askBrain(named, true, { ref: option.ref, kind: option.kind }); else chat.seedComposer(named);
  };
  return <Button size="lg" block data-testid="session-agent-task" onClick={giveTask}>{t('panel.giveTask')}</Button>;
}
