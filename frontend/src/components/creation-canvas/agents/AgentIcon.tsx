import type { CSSProperties } from 'react';
import { agentColourIndex } from '@builderforce/agent-world/stage';
import { initialsOf } from '@/lib/initials';
import { figureIdOf } from '@/lib/sessionAgents/sessionAgentRoster';
import styles from './sessionAgents.module.css';

/** An agent's mark: its initials in the colour its figure wears in the World. Decoration: its name is always beside it. */
export function AgentIcon({ agentRef, name }: { agentRef: string; name: string }) {
  const colour = { '--agent': `var(--aw-agent-${agentColourIndex(figureIdOf(agentRef))}, var(--accent))` } as CSSProperties;
  return <span className={styles.icon} style={colour} aria-hidden="true">{initialsOf(name)}</span>;
}
