/*
 * No `'use client'`: loaded only by the World page's client island.
 */
import { useContext, type CSSProperties } from 'react';
import { useTranslations } from 'next-intl';
import { avatarColor } from '@builderforce/design-system/avatar';
import { HeaderBrain, WorldHeader, type WorldBrainNews } from '@builderforce/knowledge-graph-view';
import { Icon } from '@/components/ui/Icon';
import { BoardHeaderSlot } from '@/components/shell/BoardHeaderSlot';
import { TeammateFace } from '@/components/team/TeammateFace';
import { useNewCanvas } from '@/components/navigation/useNewCanvas';
import { TenantProjectSwitcher } from '@/components/TenantProjectSwitcher';
import { useAttention } from '@/lib/useAttention';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useOptionalBrainContext } from '@/lib/brain';
import { useAgentWorldCopy } from '@/lib/knowledge/useAgentWorldCopy';
import { useTeamRoster } from '@/lib/team/useTeamRoster';
import { PhoneLogo } from '../chrome/PhoneShell';
import { ProjectSwitcher } from '../chrome/ProjectSwitcher';
import { PeoplePopover } from '../chrome/PeoplePopover';
import { useWorldHeaderSideMounts, useWorldHeaderToolsMount } from '../chrome/worldHeaderTools';
import { WholeWorldBuild } from '../worldBuild/WholeWorldBuild';
import shellStyles from '../CreationCanvas.module.css';
import headerStyles from '../styles/sessionHeader.module.css';
import styles from './wholeWorld.module.css';

/** Faces on the button before the count takes over, as on a board (`HeaderPeople`). */
const FACES = 3;
/** A person fills their disc, which has the colour (`.faces`). */
const FILL = { width: '100%', height: '100%', flex: 'none', background: 'none', color: 'inherit', fontSize: 'inherit' };
const disc = (name: string) => ({ '--face': avatarColor(name) }) as CSSProperties;

/** The team, and under it the workspace's own controls, which the shell draws in while it is open. To read: no board is on show to bring anybody to. */
function WorldPeople() {
  const t = useTranslations('team');
  const { members } = useTeamRoster();
  const shellControls = useContext(BoardHeaderSlot);
  const more = members.length - FACES;
  return <PeoplePopover
    label={t('barLabel')}
    trigger={members.length === 0 ? <Icon name="users" size={15} /> : <span className={headerStyles.faces} aria-hidden="true">
      {members.slice(0, FACES).map((member) => (member.kind === 'agent' ? <TeammateFace key={member.id} member={member} head />
        : <i key={member.id} style={disc(member.name)}><TeammateFace member={member} style={FILL} /></i>))}
      {more > 0 && <b>{`+${more}`}</b>}
    </span>}
  >
    {() => <div className={headerStyles.people} data-testid="whole-world-people">
      {members.length > 0 && <ul className={styles.team}>
        {members.map((member) => <li key={member.id}>
          <TeammateFace member={member} />
          <span>{member.name}</span>
          <small>{member.role ?? t('roleTeammate')}</small>
        </li>)}
      </ul>}
      <div ref={shellControls} className={headerStyles.shellControls} />
    </div>}
  </PeoplePopover>;
}

/** Brain over the whole World: the chat of the page, which the button opens and closes, and what happened in any chat while it is shut. */
function WholeWorldBrain() {
  const t = useTranslations('attention');
  const copy = useAgentWorldCopy();
  const hasTenant = useOptionalAuth()?.hasTenant ?? false;
  const brain = useOptionalBrainContext();
  const shut = !brain?.open;
  // Read only while the chat is shut: open, the panel reads it itself.
  const { counts } = useAttention(undefined, hasTenant && shut);
  if (!brain) return null;
  const news = (): WorldBrainNews | undefined => {
    if (!shut) return undefined;
    if (counts.awaiting > 0) return { tone: 'needs', count: counts.awaiting, label: t('needsYou', { count: counts.awaiting }) };
    return counts.unread > 0 ? { tone: 'unread', count: counts.unread, label: t('unread', { count: counts.unread }) } : undefined;
  };
  return <HeaderBrain copy={copy} brain={{
    shown: brain.open,
    toggle: () => brain.setOpen(!brain.open),
    news: news(),
    working: shut && counts.running > 0 ? t('runningCount', { count: counts.running }) : undefined,
  }} />;
}

/**
 * The World's ONE header (`WorldHeader`) with no session entered, for everybody: the project, where you are, what needs you, the
 * team, Build and Brain. Nothing is saved or shared here, so neither is offered: a board held behind this page is not what it is about.
 */
export function WholeWorldHeader() {
  const auth = useOptionalAuth();
  const mount = useWorldHeaderToolsMount();
  const side = useWorldHeaderSideMounts();
  const th = useTranslations('creationCanvas.studioHeader');
  const { newCanvas } = useNewCanvas();
  return <div className={`${shellStyles.canvasPortal} ${styles.header}`}>
    <WorldHeader
      logo={<PhoneLogo />}
      project={<ProjectSwitcher currentId={null} workspace={auth?.isAuthenticated && auth.tenant ? <TenantProjectSwitcher align="start" /> : undefined} />}
      place={<div ref={mount} className={styles.place} data-testid="whole-world-place" />}
      search={<div ref={side.search} className={styles.place} />}
      build={<WholeWorldBuild />}
      create={{ label: th('newApp'), run: () => void newCanvas() }}
      needs={<div ref={side.needs} className={styles.place} data-testid="whole-world-needs" />}
      session={<span className={headerStyles.part} data-header-part="people"><WorldPeople /></span>}
      brain={<WholeWorldBrain />}
    />
  </div>;
}
