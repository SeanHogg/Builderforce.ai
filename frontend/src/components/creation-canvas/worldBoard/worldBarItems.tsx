// No 'use client' directive: read only inside the `CreationCanvas` client boundary.
import type { RefObject } from 'react';
import type { useTranslations } from 'next-intl';
import type { IconBarItem } from '@builderforce/design-system/react';
import type { ConnectPress } from './useConnectTool';
import type { SelectedConnection } from './WorldConnectMenu';
import look from './worldBarLook.module.css';

type T = ReturnType<typeof useTranslations>;
type ButtonRef = RefObject<HTMLButtonElement | null>;

interface ConnectItem {
  t: T;
  connection: SelectedConnection;
  tool: ConnectPress;
  buttonRef: ButtonRef;
  /** Opens the question which way out the connection leaves by. */
  askWayOut: () => void;
}

/** Connect: the two that are selected, or the tool in hand for the next two picked. */
export function connectItem({ t, connection, tool, buttonRef, askWayOut }: ConnectItem): IconBarItem {
  const asks = connection.ask !== null;
  const run = tool.on ? () => tool.press() : asks ? askWayOut : connection.run ?? (() => tool.press(connection.from));
  const title = connection.held ? t('noticeObjectLocked') : connection.title ?? t('worldBar.connectHint');
  // It is a switch only while it is in hand: with two selected it acts once.
  return { id: 'connect', label: t('outlineAct.connect'), icon: 'link', disabled: connection.held, pressed: tool.on || undefined, title, expands: asks, buttonRef, run };
}

/** Who may change the session has steps to take back, and so has who may only build on the workspace's ground. */
export const offersUndo = (canEdit: boolean, build: IconBarItem | null): boolean => canEdit || (build !== null && !build.disabled);

/** Everything else by name. `count`: how many objects are selected on the ground; several are named on it. */
export function toolsMenuItem({ t, count, buttonRef, run }: { t: T; count: number; buttonRef: ButtonRef; run: () => void }): IconBarItem {
  const several = count > 1;
  return {
    id: 'menu', label: several ? t('selectedCount', { count }) : t('worldBar.toolsMenu'), icon: 'tools', shown: true, expands: true, buttonRef, run, data: { 'data-testid': 'world-tools-button' },
    // A phone hides the words: the count stands beside the icon there.
    badge: several ? <span aria-hidden className={look.count}>{count}</span> : undefined,
  };
}
