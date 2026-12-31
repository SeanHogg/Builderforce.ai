import { htmlToMarkdown } from '@/lib/richText';
import { isAuthedMediaUrl } from '@/lib/loadAuthedImage';
import { reportBackgroundFailure } from '@/lib/reportError';
import { openAuthedMediaUrl, uploadReferenceOf } from '@/lib/useAuthedMediaUrl';
import { mediaReferenceOf, resolveMarkdownMediaUrl } from '@/domains/canvas/infrastructure/localFirst/boardMediaUrls';
import { MEDIA_URL_PREFIX, mediaUrl, replaceMediaRefs } from '@/domains/canvas/infrastructure/localFirst/boardRecords';
import { withDocxRelationship } from '@/lib/office/docx';

/**
 * The figures inside the document editor's `contenteditable`, which React does not own, so `AuthedImg`
 * cannot stand in it. Each `<img>` DISPLAYS a temporary object URL and carries the URL the document
 * STORES in {@link REFERENCE}; reading the document back always writes the stored one. One with no `src`
 * is still loading or could not be read, and the stylesheet draws a placeholder for it.
 */
const REFERENCE = 'data-media-reference';

/** Edits that can bring in a figure this editor has not loaded, or bring back one deleted while it was loading. */
const BRINGS_FIGURES: ReadonlySet<string> = new Set(['insertFromPaste', 'insertFromDrop', 'historyUndo', 'historyRedo']);

const isStoredReference = (url: string): boolean => url.startsWith(MEDIA_URL_PREFIX) || isAuthedMediaUrl(url);

/** The URL the document stores for a figure, from its reference or from what it displays; `undefined` for any other picture. */
function referenceOf(image: Element): string | undefined {
  const reference = image.getAttribute(REFERENCE);
  if (reference && isStoredReference(reference)) return reference;
  const src = image.getAttribute('src') ?? '';
  return isStoredReference(src) ? src : mediaReferenceOf(src) ?? uploadReferenceOf(src);
}

/** Set only what differs: an untouched figure must not reload. An attribute moves neither the caret nor the undo history. */
function setAttribute(image: Element, name: string, value: string): void {
  if (image.getAttribute(name) !== value) image.setAttribute(name, value);
}

/** An upload's URL in markdown, from and up to whatever ends a link or an attribute. It is only tried where one can start: a long inline picture is passed over once. */
const UPLOAD_REF = /(?<![^\s()<>"'[\]|])[^\s()<>"'[\]|]*\/api\/brain\/uploads\/[^\s()<>"'[\]|]+/g;
/** Set around each reference to split a document at; no document holds it. */
const MARK = '\u0000';

/** The document cut at its stored references: text at the even places, references at the odd ones. */
const cutAtReferences = (markdown: string): string[] =>
  replaceMediaRefs(markdown, (id, docxRel) => `${MARK}${docxRel === undefined ? mediaUrl(id) : withDocxRelationship(mediaUrl(id), docxRel)}${MARK}`)
    .replace(UPLOAD_REF, (url) => `${MARK}${url}${MARK}`)
    .split(MARK);

/** Old reference to new, when they are ALL that differs between two documents; otherwise `undefined`. */
function movedReferences(from: string, to: string): Map<string, string> | undefined {
  const before = cutAtReferences(from);
  const after = cutAtReferences(to);
  if (before.length !== after.length) return undefined;
  const moves = new Map<string, string>();
  for (const [index, part] of before.entries()) {
    const next = after[index]!;
    if (index % 2 === 0) {
      if (part !== next) return undefined;
      continue;
    }
    // One reference that went two ways cannot be followed by name.
    if ((moves.get(part) ?? next) !== next) return undefined;
    moves.set(part, next);
  }
  return moves;
}

export interface DocumentFigures {
  /** Replace the surface's content with `html`, its figures loading through the app's own access. */
  write: (surface: HTMLElement, html: string) => void;
  /**
   * Follow a document that changed from `from` to `to` in nothing but where its media is stored: each figure takes its
   * new reference in place, found by its old one, so text typed since, the caret and the undo history all stay.
   * `false`, with nothing touched, for any other change.
   */
  retarget: (surface: HTMLElement, from: string, to: string) => boolean;
  /** Give every figure on the surface its reference and this editor's own URL. */
  load: (surface: HTMLElement) => void;
  /** {@link load}, after an edit that can have brought figures in. */
  afterInput: (surface: HTMLElement, event: Event) => void;
  /** The surface as markdown. A temporary `blob:` URL never reaches it. */
  read: (surface: HTMLElement) => string;
  /** Cancel pending figures and revoke the URLs made for this editor. */
  release: () => void;
}

/** An upload whose request can still succeed later is asked for again at the next paste, undo or save; one that
 * keeps failing waits this long first, doubling to the maximum, so an autosave during an outage does not repeat it. */
const FIRST_RETRY_WAIT_MS = 5_000;
const MAX_RETRY_WAIT_MS = 5 * 60_000;

interface OpenedUpload {
  url?: string;
  /** When it may be asked for again. Never, while it is pending, once it is shown, and after a refusal. */
  retryAt: number;
  failures: number;
  release: () => void;
}

export function createDocumentFigures(): DocumentFigures {
  /** Uploads opened for this editor, kept so neither a revised document nor a save asks again before `retryAt`. */
  const uploads = new Map<string, OpenedUpload>();
  /** Pictures already reported as unsavable, so an autosave does not report the same one each time. */
  const reported = new Set<string>();

  function openUpload(surface: HTMLElement, reference: string): string | undefined {
    const known = uploads.get(reference);
    if (known && Date.now() < known.retryAt) return known.url;
    const upload: OpenedUpload = { retryAt: Infinity, failures: known?.failures ?? 0, release: () => undefined };
    uploads.set(reference, upload);
    upload.release = openAuthedMediaUrl(reference, (url) => {
      upload.url = url;
      load(surface);
    }, (retryable) => {
      if (!retryable) return;
      upload.retryAt = Date.now() + (upload.failures ? Math.min(FIRST_RETRY_WAIT_MS * 2 ** (upload.failures - 1), MAX_RETRY_WAIT_MS) : 0);
      upload.failures += 1;
    });
    return undefined;
  }

  function bind(surface: HTMLElement, root: ParentNode): void {
    for (const image of root.querySelectorAll('img')) {
      const reference = referenceOf(image);
      if (!reference) continue;
      const url = isAuthedMediaUrl(reference) ? openUpload(surface, reference) : resolveMarkdownMediaUrl(reference);
      setAttribute(image, REFERENCE, reference);
      if (url) setAttribute(image, 'src', url);
      // Another view's object URL stays on screen until this editor has its own.
      else if (!image.getAttribute('src')?.startsWith('blob:')) image.removeAttribute('src');
    }
  }

  function load(surface: HTMLElement): void {
    bind(surface, surface);
  }

  function reportUnsaved(src: string): void {
    if (reported.has(src)) return;
    reported.add(src);
    void reportBackgroundFailure({
      title: 'Document picture not saved',
      message: 'A picture in a document shows a temporary URL that matches no stored file, so it was left out of the save.',
      level: 'warning',
    });
  }

  return {
    write(surface, html) {
      // A template is inert: nothing is requested until its figures have a URL the page may load.
      const template = document.createElement('template');
      template.innerHTML = html;
      bind(surface, template.content);
      surface.replaceChildren(template.content);
    },
    retarget(surface, from, to) {
      const moves = movedReferences(from, to);
      if (!moves) return false;
      for (const image of surface.querySelectorAll('img')) {
        const next = moves.get(referenceOf(image) ?? '');
        if (next) setAttribute(image, REFERENCE, next);
      }
      for (const link of surface.querySelectorAll('a[href]')) {
        const next = moves.get(link.getAttribute('href')!);
        if (next) setAttribute(link, 'href', next);
      }
      load(surface);
      return true;
    },
    load,
    afterInput(surface, event) {
      if (BRINGS_FIGURES.has((event as InputEvent).inputType)) load(surface);
    },
    read(surface) {
      const template = document.createElement('template');
      template.innerHTML = surface.innerHTML;
      for (const image of template.content.querySelectorAll('img')) {
        const src = image.getAttribute('src') ?? '';
        const reference = referenceOf(image);
        image.removeAttribute(REFERENCE);
        if (reference) image.setAttribute('src', reference);
        else if (src.startsWith('blob:')) {
          reportUnsaved(src);
          image.remove();
        }
      }
      return htmlToMarkdown(template.innerHTML);
    },
    release() {
      for (const upload of uploads.values()) upload.release();
      uploads.clear();
    },
  };
}
