// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useContext, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { BoardHeaderSlot } from '@/components/shell/BoardHeaderSlot';
import { TeamBar } from '@/components/team/TeamBar';
import { useBoardOnScreen } from '@/lib/canvas/BoardOnScreenContext';
import { useCanvasLiveSlice } from '../canvasBoardSlices';
import { useCanvasRoom } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { memberAvatarClass, memberInitials } from '../rosterAvatar';
import { CanvasRoster } from './CanvasRoster';
import { StudioPopover } from './StudioPopover';
import chromeStyles from '../styles/chrome.module.css';
import styles from '../styles/sessionHeader.module.css';

/** Faces on the button before the count takes over. */
const FACES = 3;
const AVATAR_CLASSES = { pink: chromeStyles.avatarPink, orange: chromeStyles.avatarOrange, green: chromeStyles.avatarGreen };

/**
 * The shell's own workspace controls (the manager's status, the role preview, setup progress), for the board on screen. They are
 * drawn by the top bar into one element that lives as long as the header does, so opening the people only puts it on show.
 */
function useShellControls(): HTMLElement | null {
  const slot = useContext(BoardHeaderSlot);
  // Cached boards stay mounted. Only the visible board receives the shell's controls.
  const mount = useBoardOnScreen() ? slot : null;
  // No document while the page is rendered on the server; nothing of this is drawn there.
  const [box] = useState(() => {
    if (typeof document === 'undefined') return null;
    const element = document.createElement('div');
    element.className = styles.shellControls ?? '';
    return element;
  });
  useEffect(() => {
    if (!mount || !box) return undefined;
    mount(box);
    return () => mount(null);
  }, [box, mount]);
  return mount ? box : null;
}

/** WHO IS HERE: the faces and how many more. Opened, everybody to follow, the team to bring in, and the workspace's own controls. */
export function HeaderPeople() {
  const t = useTranslations('creationCanvas');
  const { followingUserId, setFollowingUserId } = useCanvasLiveSlice();
  const { currentUserId } = useCanvasRoom();
  const { rosterMembers: members, seatedAgents } = useCanvasActionGroup('brain');
  const shellControls = useShellControls();
  const more = members.length - FACES;
  return <StudioPopover
    label={t('rosterChip', { count: members.length })}
    trigger={members.length === 0 ? <Icon name="users" size={15} /> : <span className={styles.faces} aria-hidden="true">
      {members.slice(0, FACES).map((member, index) => <i key={member.userId} className={memberAvatarClass(index, AVATAR_CLASSES)}>{memberInitials(member.displayName)}</i>)}
      {more > 0 && <b>{`+${more}`}</b>}
    </span>}
  >
    {() => <div className={styles.people} data-testid="canvas-header-people">
      <CanvasRoster members={members} limit={members.length} followingUserId={followingUserId} currentUserId={currentUserId} setFollowingUserId={setFollowingUserId} />
      <TeamBar variant="bar" onBoard={seatedAgents} />
      {shellControls && <div ref={(box) => { box?.append(shellControls); }} />}
    </div>}
  </StudioPopover>;
}
