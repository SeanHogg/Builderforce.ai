/**
 * The document editor — word processing, on the card AND at page scale.
 *
 * When a person asks the canvas for a document they get a document, and the very
 * next thing they want is to change a sentence, bold a phrase, and take it away
 * as a file. Sending them to a markdown textarea in a side panel to do that is
 * asking them to learn a syntax to fix a typo.
 *
 * The surface is a `contenteditable` that React deliberately does NOT own: the
 * children are written once with `markdownToHtml` and from then on the browser
 * mutates them under the caret. React re-rendering that subtree would move the
 * cursor on every keystroke. Markdown remains the only stored form — the body is
 * read back through `htmlToMarkdown` on blur, on a pause in typing, and before
 * any export — so the card, the Files library, Brain's context, and the .docx
 * writer all keep reading the one document they always did.
 *
 * ── ONE EDITOR, TWO SCALES ───────────────────────────────────────────────────
 * `scale` is a MEASURE, not a second editor. On a card the document is being
 * RECOGNISED, so the type is 9px and the writing area is a 340px box. On the
 * page runtime it is being WRITTEN, so the base type is a readable 15px, the
 * sheet takes the room a page assumes, the toolbar sticks to the top of the
 * scroll the way a ribbon does, and the PAGE scrolls rather than a box inside
 * it. Every one of those is a value in the stylesheet keyed off `data-scale` —
 * no branch here draws a different editor, because two editors is how the card
 * and the page end up disagreeing about what bold looks like.
 *
 * ── WHAT THE TOOLBAR MAY CONTAIN ─────────────────────────────────────────────
 * Exactly what `richText` can round-trip, and nothing else. A control that
 * produced a style the save silently dropped would be a lie told once per
 * keystroke — which used to rule out underline, a font, a colour and alignment,
 * because markdown itself has no syntax for any of them. It rules out nothing
 * now: those four are written as the attribute spans `richFormat.ts` defines
 * (`[text]{u color=#c0392b}`, `{align=center}`), which `richText` reads and
 * writes on the way in and out of this surface, and which the print sheet, the
 * `.docx`/`.pdf` writers and the card's own renderer all parse the same way.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import styles from './styles/documents.module.css';
import { markdownToHtml } from '@/lib/richText';
import { createDocumentFigures } from './documentFigures';
import { DocumentToolbar, holdSelection } from './DocumentToolbar';
import { NO_MARKS, enclosingTag, marksAtCaret, type DocumentMarks } from './documentCommands';
import { escapeHtml, richMarksCss, type RichMarks } from '@builderforce/creation-canvas-contract';

/** Write the body back this long after the last keystroke, so a session that
 * ends without a blur — a closed tab, a dragged card — still keeps the edit. */
const AUTOSAVE_MS = 1200;

/** The shape a fresh table arrives in. Three columns is what fits the card's
 * measure without a horizontal scrollbar on the first keystroke. */
const TABLE_COLUMNS = 3;
const TABLE_ROWS = 3;

export interface DocumentEditorProps {
  /** The stored body. An external rewrite — Brain revising the document while it
   * is open — replaces the surface; an echo of our own commit does not. */
  markdown: string;
  /** Accessible name for the editing region, so a board of documents does not
   * present six identically-named editors. */
  label: string;
  /** How much room the editor has. `card` is the ~340px node body it was born
   * in; `page` is the page runtime, where a document is actually written. */
  scale?: 'card' | 'page';
  onCommit: (markdown: string) => void;
}

export function DocumentEditor({ markdown, label, scale = 'card', onCommit }: DocumentEditorProps) {
  const t = useTranslations('creationCanvas.editor');
  const tCommon = useTranslations('common');
  const surface = useRef<HTMLDivElement>(null);
  /** The markdown the surface currently represents. Guards the load effect from
   * re-writing the DOM (and dropping the caret) when the parent echoes back the
   * value we just committed. */
  const loaded = useRef<string | null>(null);
  const [figures] = useState(createDocumentFigures);
  const savedRange = useRef<Range | null>(null);
  const autosave = useRef<number>(0);
  const [marks, setMarks] = useState<DocumentMarks>(NO_MARKS);
  /** Which insertion the URL row is collecting for, or `null` when it is shut.
   * A link and an image ask the same question and differ only in what they
   * write, so they share one row rather than growing a second identical one. */
  const [inserting, setInserting] = useState<null | 'link' | 'image'>(null);
  const [insertUrl, setInsertUrl] = useState('');
  /** What the status bar reports. Read from the live DOM rather than derived
   * from the `markdown` prop, which only changes when the autosave fires — a
   * count that lags a second behind the typing is worse than no count. */
  const [stats, setStats] = useState({ words: 0, characters: 0 });
  const measuring = useRef<number>(0);

  /**
   * Count what is on the surface — but only when something is showing the count,
   * and at most once a frame.
   *
   * `innerText` is not a free read: it forces layout, and this is on the keystroke
   * path. The card never renders the status bar, so it never pays; the page reads
   * once per frame rather than once per character, which is the difference between
   * a live count and a reflow per keypress on a long document.
   */
  const measure = useCallback(() => {
    if (scale !== 'page' || measuring.current) return;
    measuring.current = window.requestAnimationFrame(() => {
      measuring.current = 0;
      const text = surface.current?.innerText ?? '';
      setStats({ words: (text.match(/\S+/g) ?? []).length, characters: text.trim().length });
    });
  }, [scale]);

  useEffect(() => () => { if (measuring.current) window.cancelAnimationFrame(measuring.current); }, []);

  useEffect(() => {
    const [node, shown] = [surface.current, loaded.current];
    if (!node || shown === markdown) return;
    loaded.current = markdown;
    if (shown === null || !figures.retarget(node, shown, markdown)) figures.write(node, markdownToHtml(markdown) || '<p><br></p>');
    measure();
  }, [figures, markdown, measure]);

  // `loaded` is cleared with the figures, so a remounted surface is written again with live ones.
  useEffect(() => () => { loaded.current = null; figures.release(); }, [figures]);

  const readMarks = useCallback(() => {
    const node = surface.current;
    if (!node || !node.contains(document.getSelection()?.anchorNode ?? null)) return;
    setMarks(marksAtCaret(node));
  }, []);

  const commit = useCallback(() => {
    const node = surface.current;
    if (!node) return;
    window.clearTimeout(autosave.current);
    figures.load(node);
    const next = figures.read(node);
    if (next === loaded.current) return;
    loaded.current = next;
    onCommit(next);
  }, [figures, onCommit]);

  const scheduleCommit = useCallback(() => {
    measure();
    window.clearTimeout(autosave.current);
    autosave.current = window.setTimeout(commit, AUTOSAVE_MS);
  }, [commit, measure]);

  useEffect(() => () => window.clearTimeout(autosave.current), []);

  // The caret can move without an input event — an arrow key, a click — and the
  // toolbar has to show what applies where the caret actually is.
  useEffect(() => {
    document.addEventListener('selectionchange', readMarks);
    return () => document.removeEventListener('selectionchange', readMarks);
  }, [readMarks]);

  const run = useCallback((command: string, value?: string) => {
    const node = surface.current;
    if (!node) return;
    node.focus();
    try { document.execCommand('styleWithCSS', false, 'false'); } catch {
      // not supported; tags are the default there
    }
    document.execCommand(command, false, value);
    readMarks();
    scheduleCommit();
  }, [readMarks, scheduleCommit]);

  const toggleCode = useCallback(() => {
    const node = surface.current;
    if (!node) return;
    node.focus();
    const existing = enclosingTag(node, 'CODE');
    if (existing) {
      existing.replaceWith(...Array.from(existing.childNodes));
    } else {
      const selected = window.getSelection()?.toString() ?? '';
      document.execCommand('insertHTML', false, `<code>${escapeHtml(selected || t('codePlaceholder'))}</code>`);
    }
    readMarks();
    scheduleCommit();
  }, [readMarks, scheduleCommit, t]);

  /** A GFM table — the one structure a word processor offers that has no editing
   * command behind it. Body cells carry a `<br>` so an empty row still has a
   * line to click into; `htmlToMarkdown` reads them back as empty cells. */
  const insertTable = useCallback(() => {
    const node = surface.current;
    if (!node) return;
    node.focus();
    const head = Array.from({ length: TABLE_COLUMNS }, (_item, index) => `<th>${escapeHtml(t('tableColumn', { index: index + 1 }))}</th>`).join('');
    const body = Array.from({ length: TABLE_ROWS }, () => `<tr>${'<td><br></td>'.repeat(TABLE_COLUMNS)}</tr>`).join('');
    document.execCommand('insertHTML', false, `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table><p><br></p>`);
    readMarks();
    scheduleCommit();
  }, [readMarks, scheduleCommit, t]);

  const openInsert = useCallback((kind: 'link' | 'image') => {
    const selection = window.getSelection();
    savedRange.current = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
    setInsertUrl('');
    setInserting(kind);
  }, []);

  const applyInsert = useCallback(() => {
    const node = surface.current;
    const url = insertUrl.trim();
    const kind = inserting;
    setInserting(null);
    if (!node || !url || !kind) return;
    node.focus();
    const range = savedRange.current;
    if (range) {
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
    if (kind === 'image') document.execCommand('insertHTML', false, `<img src="${escapeHtml(url)}" alt="">`);
    else if (range && !range.collapsed) document.execCommand('createLink', false, url);
    else document.execCommand('insertHTML', false, `<a href="${escapeHtml(url)}">${escapeHtml(url)}</a>`);
    figures.load(node);
    scheduleCommit();
  }, [figures, insertUrl, inserting, scheduleCommit]);

  /** The selection's own HTML, so a mark wraps what was actually selected —
   *  including whatever emphasis it already carries — rather than its plain
   *  text. `null` when there is nothing selected to wrap. */
  const selectedHtml = useCallback((node: HTMLElement): string | null => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
    if (!node.contains(selection.anchorNode) || !node.contains(selection.focusNode)) return null;
    const holder = document.createElement('div');
    holder.appendChild(selection.getRangeAt(0).cloneContents());
    return holder.innerHTML;
  }, []);

  /**
   * Apply a colour, a font or a size to the selection.
   *
   * Written by hand rather than through `run`/`execCommand`: none of the three
   * has a cross-browser command that survives as the plain `<span style>`
   * `richText` reads back, so the markup is built directly — the same shape
   * `richText`'s own `markedHtml` produces, underline innermost and the span
   * outside it, so a colour applied over an underlined phrase reads back as one
   * mark instead of two nested ones disagreeing about order.
   */
  const applyMarks = useCallback((marks: RichMarks, placeholder: string) => {
    const node = surface.current;
    if (!node) return;
    node.focus();
    const html = selectedHtml(node) ?? escapeHtml(placeholder);
    const css = richMarksCss({ ...marks, underline: false });
    const wrapped = css ? `<span style="${escapeHtml(css)}">${html}</span>` : html;
    document.execCommand('insertHTML', false, wrapped);
    readMarks();
    scheduleCommit();
  }, [readMarks, scheduleCommit, selectedHtml]);

  return <div className={`${styles.docEditor} nodrag nowheel`} data-scale={scale} onPointerDownCapture={(event) => event.stopPropagation()}>
    <DocumentToolbar
      marks={marks}
      inserting={inserting}
      onCommand={run}
      onToggleCode={toggleCode}
      onMarks={applyMarks}
      onInsert={openInsert}
      onInsertTable={insertTable}
    />

    {inserting && <div className={styles.docLinkRow}>
      <input
        autoFocus
        value={insertUrl}
        inputMode="url"
        placeholder={inserting === 'image' ? t('imagePlaceholder') : t('linkPlaceholder')}
        aria-label={inserting === 'image' ? t('imageUrl') : t('linkUrl')}
        onChange={(event) => setInsertUrl(event.target.value)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Enter') { event.preventDefault(); applyInsert(); }
          if (event.key === 'Escape') { event.preventDefault(); setInserting(null); }
        }}
      />
      <button type="button" onMouseDown={holdSelection} onClick={applyInsert}>{t('insertApply')}</button>
      <button type="button" onMouseDown={holdSelection} onClick={() => setInserting(null)}>{tCommon('cancel')}</button>
    </div>}

    <div
      ref={surface}
      className={`${styles.docSurface} ${styles.documentMarkdown}`}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline
      aria-label={label}
      spellCheck
      onInput={(event) => { figures.afterInput(event.currentTarget, event.nativeEvent); scheduleCommit(); }}
      onBlur={commit}
      onFocus={readMarks}
      onKeyUp={readMarks}
      onMouseUp={readMarks}
      // Backspace and Delete inside a document must edit text, not remove the
      // object from the board, and the board's shortcuts listen on the document.
      onKeyDown={(event) => {
        event.stopPropagation();
        const chord = event.metaKey || event.ctrlKey;
        if (chord && event.key.toLowerCase() === 's') { event.preventDefault(); commit(); return; }
        if (chord && event.key.toLowerCase() === 'k') { event.preventDefault(); openInsert('link'); return; }
        // Tab nests a list item, the way it does in a word processor. Outside a
        // list it stays "leave this field", which is how a keyboard user gets
        // back out of the document.
        if (event.key === 'Tab' && surface.current && enclosingTag(surface.current, 'LI')) {
          event.preventDefault();
          run(event.shiftKey ? 'outdent' : 'indent');
        }
      }}
    />

    {scale === 'page' && <p className={styles.docStatus}>
      <span>{t('words', { count: stats.words })}</span>
      <span>{t('characters', { count: stats.characters })}</span>
    </p>}
  </div>;
}
