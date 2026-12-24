import { describe, expect, it } from 'vitest';
import { judgeSignalsOf } from './reviewJudgePass.js';

describe('judgeSignalsOf entry names ignore case (manifests and docs alike)', () => {
    const signals = judgeSignalsOf(null, undefined);
    const entry = (path: string): boolean | undefined => signals.entry?.(path);

    it('regression: an upper-cased manifest name opens a folder, as the lower-cased list it replaced did', () => {
        for (const path of ['web/Package.JSON', 'crates/a/CARGO.TOML', 'svc/GO.MOD']) expect(entry(path), path).toBe(true);
    });

    it('regression: an upper-cased entry doc still opens a folder', () => {
        expect(entry('docs/README.MD')).toBe(true);
    });
});
