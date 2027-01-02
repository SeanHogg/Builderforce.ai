// No `'use client'`: drawn only by components that are already past the boundary.
import type { CSSProperties } from 'react';
import { Avatar } from '@seanhogg/builderforce-brain-ui';
import { avatarSources } from '@/lib/avatarSources';
import type { TeamRosterMember } from '@/lib/kernel/kernelApi';
import styles from './TeamBar.module.css';

/** One teammate's face, wherever the roster is drawn: their picture, else the initials of their name, as every other list draws them. */
export function TeammateFace({ member, title, style, head }: { member: TeamRosterMember; title?: string; style?: CSSProperties; /** An agent as the head of its figure (`Avatar`). */ head?: boolean }) {
  return member.avatarUrl
    ? <img className={styles.avatar} {...avatarSources(member.avatarUrl, 20)} alt="" width={20} height={20} />
    : <Avatar name={member.name} kind={member.kind} agentRef={member.id} area={member.area} size={20} {...(title && { title })} {...(style && { style })} {...(head && { head })} />;
}
