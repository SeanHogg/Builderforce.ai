import { describe, expect, it, vi } from 'vitest';
import { createTranslator } from 'next-intl';
import { StudioError, studioErrorText } from '@builderforce/model-studio';
import de from '@/i18n/messages/de.json';
import en from '@/i18n/messages/en.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import zh from '@/i18n/messages/zh.json';
import { createOwnedEntries, takenByOther, type FolderHandle } from './saveFolderEntries';

vi.mock('@/lib/reportError', () => ({ recordedFailure: () => () => undefined }));

/** What the Studio shows for `error` in `locale`, from the real catalog. */
function shown(error: unknown, locale: string, messages: { modelStudio: unknown }): string {
  const t = createTranslator({ locale, messages: { modelStudio: messages.modelStudio } as never });
  return studioErrorText({ t: t as never, errorText: () => 'raw' })(error);
}

describe('takenByOther', () => {
  it('regression: is a coded studio error that keeps the browser name of the refusal', () => {
    const error = takenByOther('tenant/abc');
    expect(error).toBeInstanceOf(StudioError);
    expect(error).toMatchObject({ code: 'artifactFolderTaken', detail: 'tenant/abc', name: 'InvalidModificationError' });
  });

  it('regression: tells the person what is in the way and what to do, never the bare path', () => {
    expect(shown(takenByOther('tenant/abc'), 'en', en)).toBe(
      'The chosen folder already contains tenant/abc, from an earlier or unfinished save. Move or delete it, or choose another folder.',
    );
  });

  it('regression: every locale words it itself, with the path', () => {
    const texts = Object.entries({ en, zh, es, fr, de }).map(([locale, messages]) => shown(takenByOther('tenant/abc'), locale, messages));
    for (const text of texts) expect(text).toMatch(/.+tenant\/abc.+/);
    expect(new Set(texts).size).toBe(5);
  });
});

describe('a file another program changed during the save', () => {
  /** The refusal of a folder whose one file has another size than what was committed to it. */
  async function changed(): Promise<unknown> {
    let size = 0;
    const file = { createWritable: async () => new WritableStream<Uint8Array>(), getFile: async () => ({ size, lastModified: 1 }) };
    const folder: FolderHandle = {
      getDirectoryHandle: async () => folder,
      getFileHandle: async (name, options) => {
        if (!options?.create) throw new DOMException(name, 'NotFoundError');
        return file;
      },
      removeEntry: async () => undefined,
    };
    const owned = await createOwnedEntries().file(folder, 'a.gguf', 'tenant/abc/a.gguf');
    size = 7;
    return owned.committed(3).catch((error: unknown) => error);
  }

  it('regression: tells the person which file, what happened and what to do, in every locale', async () => {
    const error = await changed();
    expect(error).toMatchObject({ code: 'artifactFileChanged', detail: 'tenant/abc/a.gguf', name: 'InvalidModificationError' });
    expect(shown(error, 'en', en)).toBe(
      'tenant/abc/a.gguf was changed by another program while the model was being saved, so the save was stopped. If that file is still there, move or delete it, then save again.',
    );
    const texts = Object.entries({ en, zh, es, fr, de }).map(([locale, messages]) => shown(error, locale, messages));
    for (const text of texts) expect(text).toContain('tenant/abc/a.gguf');
    expect(new Set(texts).size).toBe(5);
  });
});
