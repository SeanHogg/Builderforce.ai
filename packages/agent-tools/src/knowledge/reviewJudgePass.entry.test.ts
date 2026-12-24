import { describe, expect, it } from 'vitest';
import { judgeSignalsOf } from './reviewJudgePass.js';

describe('judgeSignalsOf entry names (docs + every ecosystem manifest from @builderforce/code/walk)', () => {
    const signals = judgeSignalsOf(null, undefined);
    const entry = (path: string): boolean | undefined => signals.entry?.(path);

    it('regression: the docs and the four manifests the hand-written list named still open a folder', () => {
        for (const path of ['README.md', 'docs/Architecture.md', 'AGENTS.md', 'web/package.json', 'crates/a/Cargo.toml', 'py/pyproject.toml', 'svc/go.mod']) {
            expect(entry(path), path).toBe(true);
        }
    });

    it('regression: every other ecosystem package manifest opens a folder too', () => {
        for (const path of ['java/pom.xml', 'app/build.gradle.kts', 'App/App.csproj', 'php/composer.json', 'Gemfile', 'Package.swift', 'native/CMakeLists.txt']) {
            expect(entry(path), path).toBe(true);
        }
    });

    it('a source file or a config that is no package is not an entry', () => {
        for (const path of ['src/index.ts', 'wrangler.toml', 'requirements.txt', 'package-lock.json']) expect(entry(path), path).toBe(false);
    });
});
