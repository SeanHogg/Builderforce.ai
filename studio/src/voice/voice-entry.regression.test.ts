import { describe, it, expect, expectTypeOf } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ClientCloneProvider, type ClientProviderOptions, type CloneSynthesizer } from './index';
import type { SpeakerEmbedding, VoiceCloneEngine } from '../engine/voice';

const here = dirname(fileURLToPath(import.meta.url));

/** Every non-test source file of the `/voice` entry. */
function voiceSources(): { file: string; text: string }[] {
  return readdirSync(here)
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
    .map((file) => ({ file, text: readFileSync(join(here, file), 'utf8') }));
}

/** Import / re-export statements whose specifier leaves the voice folder. */
function outwardStatements(text: string): string[] {
  const statements = text.match(/^\s*(?:import|export)\s[^;]*?from\s+['"]\.\.\/[^'"]*['"]/gm) ?? [];
  const bare = text.match(/^\s*import\s+['"]\.\.\/[^'"]*['"]/gm) ?? [];
  return [...statements, ...bare].map((s) => s.trim());
}

describe('/voice entry', () => {
  it('regression: the /voice entry has no runtime import of the diffusion/onnx engine', () => {
    const offenders: string[] = [];
    for (const { file, text } of voiceSources()) {
      for (const statement of outwardStatements(text)) {
        // `import type ...` and `export type ...` are erased at build time; anything
        // else would drag the engine (onnxruntime-web / transformers) into /voice.
        if (!/^(?:import|export)\s+type\b/.test(statement)) offenders.push(`${file}: ${statement}`);
      }
      // Inline `import { type X } from` is NOT erased by every bundler config.
      expect(text, `${file} must not import a studio package by name`).not.toMatch(
        /from\s+['"]@seanhogg\/builderforce-studio/,
      );
    }
    expect(offenders).toEqual([]);
  });

  it('regression: voice uses studio\'s real SpeakerEmbedding type', () => {
    // The mirrors `StudioSpeakerEmbedding` / `StudioCloneEngine` are gone: the
    // provider takes the engine's own types, so a real embedding and a real
    // engine are accepted as-is and a drifted shape fails type-checking.
    expectTypeOf<ClientProviderOptions['speaker']>().toEqualTypeOf<SpeakerEmbedding>();
    expectTypeOf<ClientProviderOptions['engine']>().toEqualTypeOf<CloneSynthesizer>();
    expectTypeOf<VoiceCloneEngine>().toMatchTypeOf<CloneSynthesizer>();

    const speaker: SpeakerEmbedding = { data: [0.1, 0.2], dim: 2, sampleRate: 24_000 };
    const provider = new ClientCloneProvider({
      engine: { synthesize: async () => { throw new Error('unused'); } },
      speaker,
    });
    expect(provider.id).toBe('clone-client');
  });
});
