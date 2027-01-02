// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { DECORATION_KINDS } from '@builderforce/creation-canvas-contract';
import type { BuildMovable } from '@builderforce/knowledge-graph-view';
import { IconBar } from '@builderforce/design-system/react';
import { AnchoredPopover } from '@/components/ui/AnchoredPopover';
import { TextField } from '@/components/ui/Field';
import { useMenuFocus } from '@/components/ui/useMenuFocus';
import menu from '../worldBoard/worldToolsMenu.module.css';
import { usePieceName } from './usePieceName';
import { carryHere, paintWith, pickPiece, setBuildMode, useBuildState } from './worldBuildStore';
import styles from './worldBuild.module.css';

interface BuildMenuProps { open: boolean; anchorRef: RefObject<HTMLButtonElement | null>; onClose: () => void }

/** `first`: what the keyboard is taken to. */
function BuildMenu({ open, anchorRef, onClose, title, lead, testId, first, children }: BuildMenuProps & { title: string; lead: string; testId: string; first: string; children: ReactNode }) {
  const layer = useRef<HTMLDivElement | null>(null);
  useMenuFocus(open, layer, anchorRef, first, onClose);
  return <AnchoredPopover open={open} anchorRef={anchorRef} layerRef={layer} onDismiss={onClose} placement="below"
    role="dialog" aria-label={title} className={`${menu.menu} ${styles.menu}`} data-testid={testId}>
    <h4>{title}</h4>
    <p>{lead}</p>
    {children}
  </AnchoredPopover>;
}

/** What can be put down on the ground. One stays in hand until it is put away, so several are placed in a row. */
export function LandscapeMenu(props: BuildMenuProps) {
  const t = useTranslations('creationCanvas.worldBuild');
  const { paint } = useBuildState();
  return <BuildMenu {...props} title={t('landscape')} lead={t('landscapeLead')} testId="world-landscape-menu" first="[data-iconbar-item]">
    <div className={styles.pieces}>
      <IconBar label={t('landscape')} mode="actions" value={null} onPick={props.onClose}
        items={DECORATION_KINDS.map((kind) => ({ id: kind, label: t(`piece.${kind}`), shown: true, pressed: paint === kind, run: () => paintWith(paint === kind ? null : kind) }))} />
    </div>
  </BuildMenu>;
}

/** From here on the list is long enough to search. */
const SEARCHED_FROM = 12;
const GROUP_WORDS = { landmark: 'groupLandmark', system: 'groupSystem', object: 'groupObject', landscape: 'groupLandscape' } as const satisfies Record<BuildMovable['group'], string>;
const GROUPS = Object.keys(GROUP_WORDS) as BuildMovable['group'][];

/** A piece of the landscape can be turned and removed as well, so it is chosen (`BuildStatus` has the rest); anything else is in hand at once. */
function take({ carry }: BuildMovable): void {
  if (carry.kind !== 'piece') { carryHere(carry); return; }
  setBuildMode('landscape');
  pickPiece(carry.piece);
}

function Movables({ onPicked }: { onPicked: () => void }) {
  const t = useTranslations('creationCanvas.worldBuild');
  const { movables } = useBuildState();
  const pieceName = usePieceName();
  const field = useId();
  const [typed, setTyped] = useState('');
  const wanted = typed.trim().toLocaleLowerCase();
  const named = movables.map((one) => ({ one, name: one.carry.kind === 'piece' ? pieceName(one.carry.piece, one.name) : one.name }));
  const found = wanted ? named.filter(({ name }) => name.toLocaleLowerCase().includes(wanted)) : named;
  const items = GROUPS.flatMap((group) => found.filter(({ one }) => one.group === group)
    .map(({ one, name }) => ({ id: one.key, label: name, group: t(GROUP_WORDS[group]), run: () => take(one) })));
  return <>
    {movables.length >= SEARCHED_FROM && <TextField id={field} type="search" label={t('moveFind')} value={typed} onChange={(event) => setTyped(event.target.value)} />}
    <div className={styles.list}>
      {items.length > 0
        ? <IconBar label={t('moveTitle')} mode="actions" orientation="vertical" value={null} onPick={onPicked} items={items} />
        : <p role="status">{t('moveNone')}</p>}
    </div>
  </>;
}

/** What can be brought to where the person looks: the World's own list of it, by kind. */
export function MoveHereMenu(props: BuildMenuProps) {
  const t = useTranslations('creationCanvas.worldBuild');
  return <BuildMenu {...props} title={t('moveTitle')} lead={t('moveLead')} testId="world-move-menu" first="input, [data-iconbar-item]">
    <Movables onPicked={props.onClose} />
  </BuildMenu>;
}
