import { describe, expect, it } from 'vitest';
import type { ComposerCommandExecutor } from '@seanhogg/builderforce-brain-embedded';
import { enComposerTranslate as t } from './enComposerTranslate.test-util';
import { buildWebComposerRegistry, webUnavailableReasons } from './useWebComposerRegistry';
import { webComposerChoiceLabels, webComposerCommandText, webComposerReasons } from './webComposerCommandText';

const text = webComposerCommandText(t);
const reasons = webComposerReasons(t);
const choices = webComposerChoiceLabels(t);
const run: ComposerCommandExecutor = async () => ({ kind: 'text', tone: 'info', lines: ['ok'] });
const CODE_COMMANDS = ['manifest', 'loc', 'scan', 'scan-fix'];

describe('the web lists /manifest, /loc, /scan and /scan-fix as runnable once a workspace registers them', () => {
  it('regression: they were listed "available in the desktop app for now"; with executors registered they are available', () => {
    const registered = Object.fromEntries(CODE_COMMANDS.map((id) => [id, run]));
    const unavailable = webUnavailableReasons(registered, reasons);
    for (const id of CODE_COMMANDS) expect(unavailable[id], id).toBeUndefined();
    const registry = buildWebComposerRegistry({ registered, environments: [], text, reasons, choices });
    for (const id of CODE_COMMANDS) expect(registry.get(id)?.availability, id).toEqual({ ok: true });
  });

  it('regression: off-workspace pages no longer say desktop-only: they say to open an app, and are still listed', () => {
    expect(reasons.needsApp).toBeTruthy();
    expect(reasons.needsApp).not.toBe(reasons.desktop);
    const registry = buildWebComposerRegistry({ registered: {}, environments: [], text, reasons, choices });
    for (const id of [...CODE_COMMANDS, 'launch']) expect(registry.get(id)?.availability, id).toEqual({ ok: false, reason: reasons.needsApp });
    // `/starter-kit` keeps its own reason.
    expect(registry.get('starter-kit')?.availability).toEqual({ ok: false, reason: reasons.starterKit });
  });

  it('a registrant may word why they cannot run (a viewer), and that reason wins over the desktop one', () => {
    const contributed = Object.fromEntries(CODE_COMMANDS.map((id) => [id, 'You can\'t edit this board']));
    const registry = buildWebComposerRegistry({ registered: {}, environments: [], text, reasons, choices, contributed });
    for (const id of CODE_COMMANDS) expect(registry.get(id)?.availability, id).toEqual({ ok: false, reason: 'You can\'t edit this board' });
  });
});
