import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { kitIssueText, webComposerChoiceLabels, webComposerCommandText, webComposerReasons, webLaunchText, type ComposerTranslate } from './webComposerCommandText';

const LOCALES = ['en', 'zh', 'es', 'fr', 'de'] as const;

const catalog = (locale: string): Record<string, unknown> => {
  const file = resolve(__dirname, '../../../i18n/messages', `${locale}.json`);
  return (JSON.parse(readFileSync(file, 'utf8')) as { composerCommands: Record<string, unknown> }).composerCommands;
};

/** Every leaf of a nested catalog object as `a.b.c` → text. */
function leaves(node: unknown, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  if (typeof node === 'string') { out.set(prefix, node); return out; }
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    for (const [path, text] of leaves(value, prefix ? `${prefix}.${key}` : key)) out.set(path, text);
  }
  return out;
}

const placeholders = (text: string): string[] => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();

/** A translator over the English catalog: the real next-intl formatter, so ICU `{count, plural, …}` is formatted as in the app. */
const english = leaves(catalog('en'));
const intl = createTranslator({ locale: 'en', messages: catalog('en') as never, onError: () => {} });
const t: ComposerTranslate = (key, values = {}) => {
  if (!english.has(key)) throw new Error(`missing composerCommands.${key}`);
  return (intl as unknown as (k: string, v: Record<string, string | number>) => string)(key, values);
};

describe('composerCommands catalog', () => {
  it('has the same keys and the same placeholders in all five catalogs, each translated (not copied from English)', () => {
    for (const locale of LOCALES.filter((l) => l !== 'en')) {
      const other = leaves(catalog(locale));
      expect([...other.keys()].sort(), `${locale} keys`).toEqual([...english.keys()].sort());
      for (const [key, text] of english) {
        expect(placeholders(other.get(key)!), `${locale} ${key} placeholders`).toEqual(placeholders(text));
      }
      // A catalog that is the English text again was never translated.
      // (Loan words that are the same word in a language — "Actions", "frontend" — are the only allowed repeats.)
      const sameWord = new Set(['menu.actionsTab', 'kitIssue.kind.frontend', 'kitIssue.kind.backend', 'kitIssue.kind.extra', 'notes.withSource']);
      const same = [...english].filter(([key, text]) => other.get(key) === text && !sameWord.has(key));
      expect(same.map(([key]) => key), `${locale} untranslated`).toEqual([]);
    }
  });
});

describe('webComposerCommandText', () => {
  const text = webComposerCommandText(t);

  it('describes every command in the registry, and names an unknown id as itself', () => {
    for (const id of ['help', 'starter-kit', 'manifest', 'scan', 'scan-fix', 'loc', 'launch']) {
      expect(text.describe(id).length, id).toBeGreaterThan(10);
    }
    expect(text.describe('starter-kit')).toContain('.builderforce/builderforce.json');
    expect(text.describe('nope')).toBe('nope');
  });

  it('words every parse problem', () => {
    expect(text.problem({ code: 'missing-arg', name: 'kit' })).toBe('Missing argument: kit');
    expect(text.problem({ code: 'missing-flag', name: 'with' })).toBe('Missing --with');
    expect(text.problem({ code: 'missing-value', name: 'with' })).toBe('--with needs a value');
    expect(text.problem({ code: 'bad-choice', name: 'kit', value: 'x', choices: ['a', 'b'] })).toBe('"x" is not a valid kit (one of: a, b)');
    expect(text.problem({ code: 'unknown-flag', name: 'zap' })).toBe('Unknown option --zap');
    expect(text.problem({ code: 'duplicate-flag', name: 'with' })).toBe('--with was given twice');
    expect(text.problem({ code: 'extra-arg', value: 'zz' })).toBe('Unexpected "zz"');
  });

  it('words the dispatch lines', () => {
    expect(text.unavailable('launch', 'later')).toBe('/launch cannot run here: later');
    expect(text.invalid('starter-kit')).toBe('/starter-kit was not run:');
    expect(text.failed('starter-kit', 'boom')).toBe('/starter-kit failed: boom');
  });

  it('words the starter-kit outcomes with the figures filled in', () => {
    expect(text.kitWritten('react-node', 12, 'My app')).toBe('Wrote the react-node starter kit: 12 files into My app.');
    expect(text.kitAlreadyInstalled('react-node', 'My app')).toContain('already installed in My app');
    expect(text.kitStopped('src/a.ts', 'offline', [])).toContain('Files already written: none');
    expect(text.kitStopped('src/a.ts', 'offline', ['a', 'b'])).toContain('Files already written: a, b');
    expect(text.services([])).toBe('Services: none');
    expect(text.resources(['db'])).toBe('Resources: db');
    expect(text.kitConflicts('My app', 3, ['a', 'b'])).toContain('overwritten: a, b');
  });

  it('words every composeKit issue', () => {
    expect(kitIssueText(t, { code: 'unknown-extra', params: { extra: 'zz', extras: ['pg', 'redis'] } } as never)).toBe('Unknown extra "zz". Extras: pg, redis.');
    expect(kitIssueText(t, { code: 'missing-requirement', params: { part: 'pg', kind: 'backend' } } as never)).toBe('"pg" needs a backend part in the kit.');
    expect(kitIssueText(t, { code: 'path-conflict', params: { key: 'a.json', kept: 'x', dropped: 'y' } } as never)).toContain('"a.json" comes from both "x" and "y"');
    expect(kitIssueText(t, { code: 'agent-conflict', params: { key: 'a', dropped: 'b' } } as never)).toContain('"b" was not added');
  });

  it('gives the disabled reasons and the disabled choices their labels', () => {
    expect(webComposerReasons(t).starterKit).toBe('Open the canvas or an app in Studio to add a starter kit');
    expect(webComposerReasons(t).desktop).toBe('Available in the desktop app for now');
    expect(webComposerChoiceLabels(t).launchStop).toBe('Stop the running app');
  });
});

describe('webLaunchText (the web /launch), in every locale', () => {
  const full = (locale: string) => JSON.parse(readFileSync(resolve(__dirname, '../../../i18n/messages', `${locale}.json`), 'utf8')) as {
    composerCommands: Record<string, unknown>;
    agentWorld: { title: string; start: string; grants: { accept: string; declined: string } };
    agentWorkforce: { tab: string; noModel: string };
    livePreview: { reason: Record<string, string> };
  };

  it.each(LOCALES)('%s words every /launch outcome from its own catalog, with the Agent World labels it quotes', (locale) => {
    const messages = full(locale);
    const known = leaves(messages.composerCommands);
    const translator = createTranslator({ locale, messages: messages.composerCommands as never, onError: (error) => { throw error; } });
    const tl: ComposerTranslate = (key, values = {}) => {
      if (!known.has(key)) throw new Error(`missing ${locale} composerCommands.${key}`);
      return (translator as unknown as (k: string, v: Record<string, string | number>) => string)(key, values);
    };
    const launch = webLaunchText(tl, {
      accept: messages.agentWorld.grants.accept,
      world: messages.agentWorld.title,
      tab: messages.agentWorkforce.tab,
      noModel: messages.agentWorkforce.noModel,
      grantsDeclined: messages.agentWorld.grants.declined,
      previewDecline: (code) => messages.livePreview.reason[code],
    });
    const lines = [
      launch.started('App'), launch.restarted('App'), launch.restartFailed('App'), launch.pending('App'), launch.inPreview('App'),
      launch.noManifest('App'), launch.launched(1), launch.launched(4), launch.alreadyLaunched, launch.review, launch.active, launch.grantsDeclined,
      launch.stopped('App'), launch.nothingToStop('App'), launch.notOnWeb('external'),
      launch.declined('App', 'runtimeUnavailable'), launch.declined('App', 'checksFailed'), launch.declined('App', 'weird', 'its detail'),
    ];
    for (const line of lines) {
      expect(line.length).toBeGreaterThan(5);
      expect(line).not.toMatch(/\{|launch\.\w+/);
    }
    expect(launch.review).toContain(messages.agentWorld.grants.accept);
    // One Play: the team starts on its own once accepted, so the review names no second "Start".
    expect(launch.review).not.toContain(messages.agentWorld.start);
    expect(launch.review).toContain(messages.agentWorld.title);
    expect(launch.launched(4)).toContain('4');
    expect(launch.declined('App', 'runtimeUnavailable')).toContain(messages.livePreview.reason.runtimeUnavailable);
    expect(launch.declined('App', 'weird', 'its detail')).toContain('its detail');
    expect(launch.noModel).toBe(messages.agentWorkforce.noModel);
  });

  it('every locale words the kit follow-ups the web /starter-kit now says', () => {
    for (const locale of LOCALES) {
      const kit = full(locale).composerCommands.kit as Record<string, string>;
      for (const key of ['launchHint', 'runRestarted', 'runRestartFailed']) expect(kit[key]?.trim(), `${locale} kit.${key}`).toBeTruthy();
      expect(kit.launchHint).toContain('/launch');
    }
  });
});
