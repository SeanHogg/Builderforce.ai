import type { MouseEvent } from 'react';
import { useTranslations } from 'next-intl';
import { IconBar, type IconBarProps } from '@builderforce/design-system/react';
import { RICH_FONTS, RICH_SIZES, type RichMarks } from '@builderforce/creation-canvas-contract';
import { ALIGN_COMMANDS, INLINE_COMMANDS, LIST_COMMANDS, NEST_COMMANDS, blockTag, type DocumentMarks } from './documentCommands';
import styles from './styles/documents.module.css';

/** `<input type="color">` accepts only a literal `#rrggbb`, never `var()` — the
 * swatch states this until the author picks a colour of their own, which is then
 * persisted as their value (see `DRAWING_FALLBACK_HEX` in `components/drawing/drawingConstants.ts`,
 * the same consumer-can't-read-a-token exemption). */
const TEXT_COLOR_FALLBACK_HEX = '#111827';

/** A toolbar press must not take focus: the selection it is about to act on
 * lives in the surface, and blurring collapses it. */
export const holdSelection = (event: MouseEvent) => { event.preventDefault(); event.stopPropagation(); };
const stop = (event: MouseEvent) => event.stopPropagation();

/** One group of icon buttons that leaves the document's selection where it is. */
function ToolGroup({ last = false, ...bar }: IconBarProps & { last?: boolean }) {
  return <div className={styles.docToolGroup} data-last={last || undefined} onMouseDown={holdSelection}><IconBar {...bar} /></div>;
}

export interface DocumentToolbarProps {
  marks: DocumentMarks;
  /** Which insertion the address row below is open for. */
  inserting: null | 'link' | 'image';
  onCommand: (command: string, value?: string) => void;
  onToggleCode: () => void;
  onMarks: (marks: RichMarks, placeholder: string) => void;
  onInsert: (kind: 'link' | 'image') => void;
  onInsertTable: () => void;
}

/** The document editor's controls: icons, with the text of the ones that are on. Holds no state of its own. */
export function DocumentToolbar({ marks, inserting, onCommand, onToggleCode, onMarks, onInsert, onInsertTable }: DocumentToolbarProps) {
  const t = useTranslations('creationCanvas.editor');
  return <div className={styles.docToolbar} role="toolbar" aria-label={t('toolbar')}>
    <ToolGroup mode="actions" label={t('historyGroup')} value={null} items={[
      { id: 'undo', label: t('undo'), icon: 'undo', run: () => onCommand('undo') },
      { id: 'redo', label: t('redo'), icon: 'redo', run: () => onCommand('redo') },
    ]} />
    <select
      className={styles.docBlockSelect}
      value={marks.block}
      aria-label={t('blockStyle')}
      onMouseDown={stop}
      onChange={(event) => onCommand('formatBlock', blockTag(event.target.value))}
    >
      <option value="p">{t('blockParagraph')}</option>
      <option value="h1">{t('blockHeading1')}</option>
      <option value="h2">{t('blockHeading2')}</option>
      <option value="h3">{t('blockHeading3')}</option>
      <option value="h4">{t('blockHeading4')}</option>
      <option value="blockquote">{t('blockQuote')}</option>
      <option value="pre">{t('blockCode')}</option>
    </select>
    <select
      className={styles.docBlockSelect}
      defaultValue=""
      aria-label={t('fontFamily')}
      onMouseDown={stop}
      onChange={(event) => { const { value } = event.target; event.target.value = ''; if (value) onMarks({ font: value }, value); }}
    >
      <option value="">{t('fontFamilyPlaceholder')}</option>
      {RICH_FONTS.map((font) => <option key={font.id} value={font.id} style={{ fontFamily: font.stack }}>{font.id}</option>)}
    </select>
    <select
      className={styles.docBlockSelect}
      defaultValue=""
      aria-label={t('fontSize')}
      onMouseDown={stop}
      onChange={(event) => { const { value } = event.target; event.target.value = ''; const size = Number(value); if (size) onMarks({ size }, `${size}pt`); }}
    >
      <option value="">{t('fontSizePlaceholder')}</option>
      {RICH_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
    </select>
    <input
      type="color"
      className={styles.docColorInput}
      aria-label={t('textColor')}
      title={t('textColor')}
      defaultValue={TEXT_COLOR_FALLBACK_HEX}
      onMouseDown={stop}
      onChange={(event) => onMarks({ color: event.target.value }, event.target.value)}
    />
    <ToolGroup mode="toggle" label={t('emphasisGroup')} value={null} items={[
      ...INLINE_COMMANDS.map((entry) => ({ id: entry.id, label: t(entry.id), icon: entry.icon, pressed: marks.inline.includes(entry.id), run: () => onCommand(entry.command) })),
      { id: 'inlineCode', label: t('inlineCode'), icon: 'code', pressed: marks.code, run: onToggleCode },
    ]} />
    <ToolGroup mode="toggle" label={t('alignGroup')} value={marks.align}
      items={ALIGN_COMMANDS.map((entry) => ({ id: entry.id, label: t(entry.label), icon: entry.icon, run: () => onCommand(entry.command) }))} />
    <ToolGroup mode="toggle" label={t('listGroup')} value={null}
      items={LIST_COMMANDS.map((entry) => ({ id: entry.id, label: t(entry.id), icon: entry.icon, pressed: marks.inline.includes(entry.id), run: () => onCommand(entry.command) }))} />
    <ToolGroup last mode="actions" label={t('insertGroup')} value={inserting} items={[
      ...NEST_COMMANDS.map((entry) => ({ id: entry.id, label: t(entry.id), icon: entry.icon, disabled: !marks.list, run: () => onCommand(entry.command) })),
      { id: 'link', label: t('link'), icon: 'link', run: () => onInsert('link') },
      { id: 'image', label: t('image'), icon: 'image', run: () => onInsert('image') },
      { id: 'table', label: t('table'), icon: 'table', run: onInsertTable },
      { id: 'rule', label: t('rule'), icon: 'horizontal-rule', run: () => onCommand('insertHorizontalRule') },
      { id: 'clear', label: t('clearFormatting'), icon: 'clear-format', run: () => onCommand('removeFormat') },
    ]} />
  </div>;
}
