import React from 'react';
import { agentColourCss, type AgentArea } from '@builderforce/agent-world/identity';
import { avatarColor, initialsOf } from '@builderforce/design-system/avatar';
import type { DirectedRecipient } from '@seanhogg/builderforce-brain-embedded';
export { avatarColor, initialsOf } from '@builderforce/design-system/avatar';

/**
 * Participant avatars — the shared way a chat, a list or a card renders WHO a participant is.
 *
 * A person is a round disc in a colour from their name. An agent is a rounded square in the colour of its AREA, by the one
 * rule every surface uses (`agentIdentity`), so its mark, its figure and its timeline lane match.
 */

export interface AvatarProps {
  name: string;
  /** 'human' gets a round disc; 'agent' a rounded square, so the two read apart. */
  kind?: DirectedRecipient['kind'];
  /** An agent's own id (`cto-t12`, `seat:finance`, `manifest:seo`): what its area and colour are decided from. */
  agentRef?: string | undefined;
  /** The area the workspace gave the agent, when the caller holds it; else the host's `AgentAreasProvider` is asked. */
  area?: AgentArea | null | undefined;
  /** Diameter in px (default 18). */
  size?: number;
  title?: string;
  style?: React.CSSProperties;
  /** An agent is drawn as the head of its figure, as in the World, its initials out of sight: where the faces stand with no names, like the header. */
  head?: boolean;
}

const AgentAreasContext = React.createContext<ReadonlyMap<string, AgentArea>>(new Map());

/** The areas a workspace gave its own agents, by agent id: every avatar under it wears them. A built-in agent's needs no telling. */
export function AgentAreasProvider({ areas, children }: { areas: ReadonlyMap<string, AgentArea>; children: React.ReactNode }) {
  return <AgentAreasContext.Provider value={areas}>{children}</AgentAreasContext.Provider>;
}

function agentPaint(id: string, area: AgentArea | null | undefined): React.CSSProperties {
  const colour = agentColourCss({ id, area });
  return {
    background: `color-mix(in srgb, ${colour} 22%, var(--bf-surface, transparent))`,
    color: 'var(--text-primary, var(--bf-text, inherit))',
    border: `1.5px solid ${colour}`,
    boxSizing: 'border-box',
  };
}

const EYE = 'linear-gradient(var(--stage-object-ink, var(--bf-surface)), var(--stage-object-ink, var(--bf-surface)))';

/** The head of an agent's figure: two eyes on its area's colour. */
function headPaint(id: string, area: AgentArea | null | undefined, size: number): React.CSSProperties {
  const eye = `${size * 0.175}px ${size * 0.3}px no-repeat`;
  return {
    height: size * 0.9, borderRadius: size * 0.25, fontSize: 0,
    background: `${EYE} 26% 48% / ${eye}, ${EYE} 74% 48% / ${eye}, ${agentColourCss({ id, area })}`,
  };
}

/** A single participant avatar: initials on a coloured disc (a person) or tile (an agent), or an agent's head. */
export function Avatar({ name, kind = 'agent', agentRef, area, size = 18, title, style, head = false }: AvatarProps) {
  const areas = React.useContext(AgentAreasContext);
  const id = agentRef ?? name;
  const paint: React.CSSProperties = head && kind !== 'human' ? {} : kind === 'human' ? { background: avatarColor(name), color: '#fff' } : agentPaint(id, area ?? areas.get(id));
  return (
    <span
      aria-hidden
      title={title ?? name}
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        width: size, height: size, flex: `0 0 ${size}px`,
        borderRadius: kind === 'human' ? '50%' : Math.round(size * 0.3),
        ...paint,
        fontSize: Math.max(8, Math.round(size * 0.44)), fontWeight: 700, lineHeight: 1,
        letterSpacing: '-0.02em', userSelect: 'none', ...(head && kind !== 'human' && headPaint(id, area ?? areas.get(id), size)), ...style,
      }}
    >
      {initialsOf(name)}
    </span>
  );
}

/**
 * The "→ recipients" badge on a directed user turn: who it was put to. One recipient
 * reads "→ [avatar] Name"; a group turn stacks up to `max` avatars and names them,
 * with "+N" for the rest (the full list is in the tooltip). Renders nothing for a
 * BRAIN turn.
 */
export function RecipientsBadge({ recipients, max = 3, size = 15 }: { recipients: readonly DirectedRecipient[]; max?: number; size?: number }) {
  if (recipients.length === 0) return null;
  const shown = recipients.slice(0, max);
  const extra = recipients.length - shown.length;
  const overlap = Math.round(size * 0.3);
  return (
    <span title={recipients.map((r) => r.name).join(', ')} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, minWidth: 0, opacity: 0.9 }}>
      <span aria-hidden style={{ opacity: 0.6 }}>→</span>
      <span style={{ display: 'inline-flex', alignItems: 'center', flex: '0 0 auto' }}>
        {shown.map((r, i) => (
          <Avatar
            key={`${r.kind}:${r.ref}`}
            name={r.name}
            kind={r.kind}
            agentRef={r.ref}
            size={size}
            // Overlapped avatars get a ring in the transcript surface's colour so each
            // disc stays distinct against its neighbour, in either theme.
            style={i > 0 ? { marginLeft: -overlap, boxShadow: '0 0 0 1.5px var(--bf-surface, #1b1b1b)' } : undefined}
          />
        ))}
      </span>
      <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {shown.map((r) => r.name).join(', ')}{extra > 0 ? ` +${extra}` : ''}
      </span>
    </span>
  );
}
