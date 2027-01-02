/*
 * No `'use client'`: loaded only by the World page's client island.
 */
import { useCallback, useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useLayoutState } from '@/lib/canvas/useWorldLayout';
import { isTypingTarget } from '@/lib/keyboardTarget';
import { BuildRow } from './BuildRow';
import { redoBuild, undoBuild, useBuildHistory } from './buildHistory';
import { useBuildSwitch } from './useBuildSwitch';
import { sayInBuild, useBuildState } from './worldBuildStore';
import styles from './worldBuild.module.css';

/** The page has one World (`WholeWorld` marks where it stands), and the button may be folded into the header's menu, away from it. */
const stageOfPage = () => document.querySelector('[data-whole-world] .aw-stage');

/** What a host that draws the World itself knows in place of the page: who is signed in to it, and where its stage is. */
export interface WholeWorldBuildProps { signedIn?: boolean; stageOf?: () => Element | null }

/** A step that could not be taken says why itself. */
const step = (act: () => Promise<boolean>) => () => { void act().then((done) => { if (done) sayInBuild(null); }); };
const undo = step(undoBuild), redo = step(redoBuild);

/** The keys the board has for its steps, which are Build's alone where no board is. */
function useUndoKeys(on: boolean): void {
  useEffect(() => {
    if (!on) return undefined;
    const press = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (!(event.ctrlKey || event.metaKey) || (key !== 'z' && key !== 'y') || isTypingTarget(event.target)) return;
      event.preventDefault();
      if (key === 'y' || event.shiftKey) redo(); else undo();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [on]);
}

/**
 * BUILD WITH NO SESSION ENTERED (the design's `#worldBuild`, in the header beside New): the towns, the HQ, the kiosks, the sessions and
 * the landscape are the workspace's, so nobody has to open a session to move them. There is no bar here, so the row has Undo and Redo.
 */
export function WholeWorldBuild({ signedIn: toHost, stageOf = stageOfPage }: WholeWorldBuildProps) {
  const t = useTranslations('creationCanvas.worldBuild');
  const tw = useTranslations('agentWorldShell');
  const toPage = useOptionalAuth()?.isAuthenticated ?? false, signedIn = toHost ?? toPage;
  const { canEdit } = useLayoutState();
  const { on } = useBuildState();
  const { canUndo, canRedo } = useBuildHistory();
  const button = useRef<HTMLButtonElement>(null);
  const { label, title, pressed, disabled, run } = useBuildSwitch({ locked: !signedIn ? tw('absentSignedOut') : canEdit ? null : t('landscapeLocked') });
  // Folded into a menu that is closed, the button is nowhere to go back to: the menu's own is.
  const backTo = useCallback(() => (button.current?.isConnected ? button.current : document.querySelector<HTMLElement>('.aw-header__project button')), []);
  useUndoKeys(on);
  return <>
    <span className={styles.header} data-header-part="build">
      <button ref={button} type="button" className="aw-header__btn aw-header__framed" data-testid="whole-world-build"
        aria-label={label} title={title} aria-pressed={pressed} aria-disabled={disabled || undefined} onClick={run}>
        <Icon name="move" size={15} /><span className="aw-header__label">{label}</span>
      </button>
    </span>
    <BuildRow session={null} stageOf={stageOf} backTo={backTo} more={[
      { id: 'undo', label: t('undo'), icon: 'undo', disabled: !canUndo, run: undo },
      { id: 'redo', label: t('redo'), icon: 'redo', disabled: !canRedo, run: redo },
    ]} />
  </>;
}
