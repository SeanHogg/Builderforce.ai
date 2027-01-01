/**
 * What the document editor's toolbar can do, as DATA: the browser editing command behind
 * each control, its icon, and how the caret's own state is read back. The editor runs them
 * and `DocumentToolbar` draws them.
 */

import type { RichAlign } from '@builderforce/creation-canvas-contract';

/** Inline marks the browser's own editing commands produce, and which
 * `richText` reads back — emphasis as markdown, underline as an attribute span. */
export const INLINE_COMMANDS = [
  { id: 'bold', command: 'bold', icon: 'bold' },
  { id: 'italic', command: 'italic', icon: 'italic' },
  { id: 'strikethrough', command: 'strikeThrough', icon: 'strikethrough' },
  { id: 'underline', command: 'underline', icon: 'underline' },
] as const;

/** Paragraph alignment. A native command per value, so the browser's own
 * alignment state (`document.queryCommandState`) is what drives the toolbar. */
export const ALIGN_COMMANDS = [
  { id: 'left', command: 'justifyLeft', icon: 'align-left', label: 'alignLeft' },
  { id: 'center', command: 'justifyCenter', icon: 'align-center', label: 'alignCenter' },
  { id: 'right', command: 'justifyRight', icon: 'align-right', label: 'alignRight' },
  { id: 'justify', command: 'justifyFull', icon: 'align-justify', label: 'alignJustify' },
] as const;

export const LIST_COMMANDS = [
  { id: 'bulletList', command: 'insertUnorderedList', icon: 'list-bullet' },
  { id: 'numberList', command: 'insertOrderedList', icon: 'list-number' },
] as const;

/** Nesting, which markdown stores as indented list items. Live only inside a
 * list: `indent` outside one produces a `<blockquote>` in most engines, which is
 * a quote appearing where the reader pressed "indent". */
export const NEST_COMMANDS = [
  { id: 'outdent', command: 'outdent', icon: 'outdent' },
  { id: 'indent', command: 'indent', icon: 'indent' },
] as const;

/** Block styles, and the tag name `formatBlock` wants for each. Not composed at
 * the call site: `formatBlock` takes an angle-bracketed tag in most engines and
 * a bare name in others, so the exact string belongs in one place. */
const BLOCK_FORMATS = ['p', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'pre'] as const;
export type BlockFormat = (typeof BLOCK_FORMATS)[number];
const BLOCK_TAGS: Readonly<Record<string, string>> = Object.fromEntries(BLOCK_FORMATS.map((name) => [name, ['<', name, '>'].join('')]));

/** The tag `formatBlock` takes for a block style; a paragraph for one it does not know. */
export const blockTag = (format: string): string => BLOCK_TAGS[format] ?? '<p>';

/** What applies where the caret is. */
export interface DocumentMarks {
  /** Ids of the inline and list commands that are on. */
  inline: readonly string[];
  block: BlockFormat;
  code: boolean;
  list: boolean;
  align: RichAlign;
}

export const NO_MARKS: DocumentMarks = { inline: [], block: 'p', code: false, list: false, align: 'left' };

/** Ask the browser which marks apply at the caret. Wrapped because
 * `queryCommandState` throws rather than returning false in some engines when
 * the selection sits outside an editable region. */
function commandActive(command: string): boolean {
  try {
    return document.queryCommandState(command);
  } catch {
    return false;
  }
}

function currentBlockFormat(): BlockFormat {
  try {
    const value = document.queryCommandValue('formatBlock').toLowerCase();
    return BLOCK_FORMATS.find((format) => format === value) ?? 'p';
  } catch {
    return 'p';
  }
}

/** The nearest ancestor of the caret carrying this tag, stopping at the editing
 * surface. Inline code has no editing command of its own and is toggled by hand;
 * list nesting has commands but only means something inside an `<li>`. Both are
 * the same walk, so it is written once. */
export function enclosingTag(root: HTMLElement, tag: string): HTMLElement | null {
  const selection = window.getSelection();
  const anchor = selection?.anchorNode ?? null;
  let node: Node | null = anchor?.nodeType === 1 ? anchor : anchor?.parentNode ?? null;
  while (node && node !== root) {
    if ((node as Element).tagName === tag) return node as HTMLElement;
    node = node.parentNode;
  }
  return null;
}

/** Everything the toolbar shows about the caret, read from the browser in one go. */
export function marksAtCaret(surface: HTMLElement): DocumentMarks {
  return {
    inline: [...INLINE_COMMANDS, ...LIST_COMMANDS].filter((entry) => commandActive(entry.command)).map((entry) => entry.id),
    block: currentBlockFormat(),
    code: !!enclosingTag(surface, 'CODE'),
    list: !!enclosingTag(surface, 'LI'),
    align: ALIGN_COMMANDS.find((entry) => commandActive(entry.command))?.id ?? 'left',
  };
}
