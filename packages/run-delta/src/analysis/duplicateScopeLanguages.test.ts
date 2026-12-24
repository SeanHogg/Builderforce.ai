import { DUPLICATE_LANGUAGES } from '@builderforce/code/duplicates';
import { describe, expect, it } from 'vitest';
import { consolidationIntent } from '../intent/consolidationIntent.js';
import { duplicateScopes, isDuplicateCandidatePath, isScopeManifestPath, measuredDirs, namedDirs, SCOPE_MANIFEST_NAMES } from './duplicateScope.js';

const ALL = DUPLICATE_LANGUAGES;

describe('isDuplicateCandidatePath with languages', () => {
    it('without languages stays JS/TS only (the default every existing caller gets)', () => {
        expect(isDuplicateCandidatePath('src/a.ts')).toBe(true);
        for (const p of ['src/a.rs', 'src/a.py', 'src/a.go', 'src/A.java']) expect(isDuplicateCandidatePath(p), p).toBe(false);
    });

    it('with the bound languages admits each of them, and only them', () => {
        for (const p of ['src/a.rs', 'src/a.py', 'src/a.go', 'src/A.java', 'src/A.cs', 'src/a.php', 'src/a.rb', 'src/a.kt', 'src/a.swift', 'src/a.c', 'src/a.cpp', 'src/a.ts']) {
            expect(isDuplicateCandidatePath(p, ALL), p).toBe(true);
        }
        expect(isDuplicateCandidatePath('src/a.rs', ['js', 'rust'])).toBe(true);
        expect(isDuplicateCandidatePath('src/a.py', ['js', 'rust'])).toBe(false);
        expect(isDuplicateCandidatePath('src/a.ts', ['rust'])).toBe(false);
    });

    it('still skips every ecosystem\'s build and dependency directories, docs and declarations', () => {
        for (const p of ['target/debug/build/a.rs', 'crates/x/target/a.rs', 'node_modules/x/a.ts', 'README.md', 'src/a.d.ts', 'src/a.min.js']) {
            expect(isDuplicateCandidatePath(p, ALL), p).toBe(false);
        }
    });
});

describe('manifest-registry scopes', () => {
    it('reads every ecosystem\'s manifest, by name or as a .csproj', () => {
        for (const name of SCOPE_MANIFEST_NAMES) expect(isScopeManifestPath(`pkg/${name}`), name).toBe(true);
        expect(isScopeManifestPath('src/App/App.csproj')).toBe(true);
        for (const p of ['pkg/notpackage.json', 'pkg/Cargo.lock', 'pkg/go.sum', 'pkg/README.md']) expect(isScopeManifestPath(p), p).toBe(false);
    });

    it('scopes a Rust change to its crate; the Cargo workspace root Cargo.toml does not count', () => {
        const manifests = ['Cargo.toml', 'crates/bfi-core/Cargo.toml', 'crates/bfi-gguf/Cargo.toml'];
        expect(duplicateScopes(['crates/bfi-core/src/cpu.rs', 'crates/bfi-gguf/src/types/q8_0.rs'], manifests, ALL)).toEqual(['crates/bfi-core', 'crates/bfi-gguf']);
        expect(duplicateScopes(['build.rs'], manifests, ALL)).toEqual(['']);
        expect(duplicateScopes(['tools/gen/src/main.rs'], manifests, ALL)).toEqual(['tools']);
    });

    it('scopes a Go change to its module and a Python change to its project (pyproject.toml or setup.py)', () => {
        const manifests = ['go.mod', 'services/api/go.mod', 'py/lib/pyproject.toml', 'py/legacy/setup.py'];
        expect(duplicateScopes(['services/api/internal/h/handler.go'], manifests, ALL)).toEqual(['services/api']);
        expect(duplicateScopes(['py/lib/src/pkg/core.py', 'py/legacy/mod/x.py'], manifests, ALL)).toEqual(['py/legacy', 'py/lib']);
    });

    it('regression: a host that binds no tree-sitter port picks no scope for a Rust-only change', () => {
        expect(duplicateScopes(['crates/bfi-core/src/cpu.rs'], ['crates/bfi-core/Cargo.toml'])).toEqual([]);
        expect(measuredDirs(['crates/bfi-core/src/cpu.rs'], ['crates/bfi-core/Cargo.toml'], undefined, ALL)).toEqual(['crates/bfi-core']);
    });

    it('widens a consolidation to the crate of a Rust file the task names', () => {
        const intent = consolidationIntent('consolidate the rows helpers in crates/bfi-core/src/kernels/rows.rs');
        expect(namedDirs(intent, ['crates/bfi-core/Cargo.toml'], ALL)).toEqual(['crates/bfi-core']);
        expect(namedDirs(intent, ['crates/bfi-core/Cargo.toml'])).toEqual([]);
    });
});
