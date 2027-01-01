import { describe, expect, it } from 'vitest';
import type { ComposerCommandExecutor } from '@seanhogg/builderforce-brain-embedded';
import { buildWebComposerRegistry, webUnavailableReasons } from './useWebComposerRegistry';

const reasons = {
  starterKit: 'Open the canvas or an app in Studio to add a starter kit',
  desktop: 'Available in the desktop app for now',
  needsApp: 'Available in the desktop app for now',
};
const choices = { manifestMove: 'move', launchStop: 'stop', launchExternal: 'external' };
const text = { describe: (id: string) => `about ${id}` };
const run: ComposerCommandExecutor = async () => ({ kind: 'text', tone: 'info', lines: ['ok'] });

const available = (registry: ReturnType<typeof buildWebComposerRegistry>, id: string) => registry.get(id)?.availability;

describe('webUnavailableReasons', () => {
  it('gives every command with no executor a reason: starter-kit asks for an app, the rest are desktop-only', () => {
    expect(webUnavailableReasons({}, reasons)).toEqual({
      'starter-kit': reasons.starterKit,
      manifest: reasons.desktop,
      launch: reasons.desktop,
      scan: reasons.desktop,
      'scan-fix': reasons.desktop,
      loc: reasons.desktop,
    });
  });

  it('leaves a command with an executor out of the list', () => {
    const unavailable = webUnavailableReasons({ 'starter-kit': run }, reasons);
    expect(unavailable['starter-kit']).toBeUndefined();
    expect(unavailable.manifest).toBe(reasons.desktop);
  });
});

describe('buildWebComposerRegistry', () => {
  it('lists every command, never hides one: with nothing registered each is disabled with its reason', () => {
    const registry = buildWebComposerRegistry({ registered: {}, environments: [], text, reasons, choices });
    expect(available(registry, 'starter-kit')).toEqual({ ok: false, reason: reasons.starterKit });
    for (const id of ['manifest', 'launch', 'scan', 'scan-fix', 'loc']) {
      expect(available(registry, id), id).toEqual({ ok: false, reason: reasons.desktop });
    }
  });

  it('regression: /assign is listed where the page names its agents, runs there, and else says why it cannot', () => {
    const input = { environments: [], text, reasons, choices, agents: [{ value: 'CMO' }] };
    expect(buildWebComposerRegistry({ registered: {}, environments: [], text, reasons, choices }).get('assign')).toBeUndefined();
    expect(available(buildWebComposerRegistry({ ...input, registered: { assign: run } }), 'assign')).toEqual({ ok: true });
    expect(available(buildWebComposerRegistry({ ...input, registered: {}, contributed: { assign: 'A draft' } }), 'assign')).toEqual({ ok: false, reason: 'A draft' });
    expect(available(buildWebComposerRegistry({ ...input, registered: {}, contributed: { assign: 'Loading' }, settling: ['assign'] }), 'assign'))
      .toEqual({ ok: false, reason: 'Loading', settling: true });
  });

  it('the built-in /help is always listed and available', () => {
    const registry = buildWebComposerRegistry({ registered: {}, environments: [], text, reasons, choices });
    const help = registry.help();
    expect(help.entries[0]?.id).toBe('help');
    expect(help.entries[0]?.availability).toEqual({ ok: true });
  });

  it('regression: a page that registers starter-kit enables it, and only it', () => {
    const registry = buildWebComposerRegistry({ registered: { 'starter-kit': run }, environments: [], text, reasons, choices });
    expect(available(registry, 'starter-kit')).toEqual({ ok: true });
    expect(available(registry, 'manifest')).toEqual({ ok: false, reason: reasons.desktop });
  });

  it('regression: a workspace that registers /launch makes it available on the web (it was listed "desktop app for now")', () => {
    const registry = buildWebComposerRegistry({ registered: { 'starter-kit': run, launch: run }, environments: [], text, reasons, choices });
    expect(available(registry, 'launch')).toEqual({ ok: true });
    for (const id of ['manifest', 'scan', 'scan-fix', 'loc']) {
      expect(available(registry, id), id).toEqual({ ok: false, reason: reasons.desktop });
    }
  });

  it('offers the kits and extras the editor offers, and no certificate-trust choice', () => {
    const registry = buildWebComposerRegistry({ registered: { 'starter-kit': run }, environments: [], text, reasons, choices });
    const kit = registry.get('starter-kit')!;
    expect(kit.args[0]?.choices?.some((choice) => choice.value === 'react-node')).toBe(true);
    expect(kit.flags?.[0]?.choices?.length).toBeGreaterThan(0);
    const launch = registry.get('launch')!;
    expect(launch.args[0]?.choices?.some((choice) => choice.value === 'trust') ?? false).toBe(false);
  });
});
