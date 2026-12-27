import { DUPLICATE_LANGUAGES } from '@builderforce/code/duplicates';
import { describe, expect, it } from 'vitest';
import { consolidationIntent } from '../intent/consolidationIntent.js';
import { duplicateScopes, isDuplicateCandidatePath, isScopeManifestPath, namedDirs } from './duplicateScope.js';

const ALL = DUPLICATE_LANGUAGES;

describe('scopes per ecosystem (review regressions)', () => {
    it('regression: a .ts file under a folder with a go.mod scopes to its package.json, not the nearer Go module', () => {
        const manifests = ['package.json', 'agent-runtime/package.json', 'agent-runtime/scripts/docs-i18n/go.mod'];
        expect(duplicateScopes(['agent-runtime/scripts/docs-i18n/run.ts'], manifests, ALL)).toEqual(['agent-runtime']);
        expect(duplicateScopes(['agent-runtime/scripts/docs-i18n/main.go'], manifests, ALL)).toEqual(['agent-runtime/scripts/docs-i18n']);
    });

    it('regression: a .rs file ignores a nearer package.json and scopes to its crate', () => {
        const manifests = ['crates/bfi/Cargo.toml', 'crates/bfi/web/package.json'];
        expect(duplicateScopes(['crates/bfi/web/src/glue.rs'], manifests, ALL)).toEqual(['crates/bfi']);
        expect(duplicateScopes(['crates/bfi/web/src/glue.ts'], manifests, ALL)).toEqual(['crates/bfi/web']);
    });

    it('regression: a .c file under nested CMakeLists.txt scopes to the OUTERMOST CMake project', () => {
        const manifests = ['native/CMakeLists.txt', 'native/lib/CMakeLists.txt', 'native/lib/src/CMakeLists.txt'];
        expect(duplicateScopes(['native/lib/src/a.c', 'native/lib/b.cpp'], manifests, ALL)).toEqual(['native']);
    });

    it('regression: a file with no manifest of its ecosystem falls back to its top-level folder', () => {
        expect(duplicateScopes(['py/lib/src/util.ts'], ['py/lib/pyproject.toml'], ALL)).toEqual(['py']);
        expect(duplicateScopes(['tools/app/x.py'], ['tools/app/package.json'], ALL)).toEqual(['tools']);
    });

    it('regression: Java and Kotlin scope to a Maven or Gradle project, C# to its .csproj', () => {
        const manifests = ['svc/pom.xml', 'android/app/build.gradle.kts', 'dotnet/App/App.csproj', 'dotnet/App/package.json'];
        expect(duplicateScopes(['svc/src/main/java/A.java', 'android/app/src/main/kotlin/B.kt', 'dotnet/App/Services/C.cs'], manifests, ALL))
            .toEqual(['android/app', 'dotnet/App', 'svc']);
    });

    it('regression: a named folder keeps the nearest-any-manifest rule; a named file uses its language', () => {
        const manifests = ['agent-runtime/package.json', 'agent-runtime/scripts/docs-i18n/go.mod'];
        expect(namedDirs(consolidationIntent('consolidate agent-runtime/scripts/docs-i18n/lib'), manifests, ALL)).toEqual(['agent-runtime/scripts/docs-i18n']);
        expect(namedDirs(consolidationIntent('consolidate agent-runtime/scripts/docs-i18n/lib/a.ts'), manifests, ALL)).toEqual(['agent-runtime']);
    });

    it('regression: wrangler.toml is a config file, never a scope manifest', () => {
        expect(isScopeManifestPath('api/wrangler.toml')).toBe(false);
        expect(duplicateScopes(['api/workers/q/src/a.ts'], ['api/workers/q/wrangler.toml', 'api/package.json'], ALL)).toEqual(['api']);
    });
});

describe('generated Go sources (review regression)', () => {
    it('regression: grpc-gateway stubs and Kubernetes zz_generated files are never candidates', () => {
        for (const p of ['api/user.pb.gw.go', 'apis/v1/zz_generated.deepcopy.go', 'apis/v1/zz_generated.openapi.go', 'pkg/zz_generated.conversion.go']) {
            expect(isDuplicateCandidatePath(p, ALL), p).toBe(false);
        }
        expect(isDuplicateCandidatePath('apis/v1/types.go', ALL)).toBe(true);
        expect(isDuplicateCandidatePath('apis/v1/not_zz_generated.go', ALL)).toBe(true);
    });
});
