import { describe, expect, it } from 'vitest';
import { isManifestPath, selectEvidence, type RepoTreeEntry } from './RepoSource';

describe('isManifestPath (every ecosystem file from @builderforce/code/walk, plus build / deploy config)', () => {
  it('regression: the manifests the hand-written list named are still manifests', () => {
    for (const path of [
      'package.json', 'svc/requirements.txt', 'pyproject.toml', 'setup.py', 'go.mod', 'pom.xml', 'build.gradle', 'build.gradle.kts',
      'Cargo.toml', 'Gemfile', 'composer.json', 'App/App.csproj', 'wrangler.toml',
      'tsconfig.json', 'tsconfig.build.json', 'Dockerfile', 'docker-compose.prod.yml', 'infra/main.tf', 'serverless.yml',
      'nx.json', 'pnpm-workspace.yaml', 'turbo.json', 'README.md', 'docs/readme.txt',
    ]) expect(isManifestPath(path), path).toBe(true);
  });

  it('regression: the registry ecosystems the hand-written list missed are manifests now', () => {
    for (const path of ['Package.swift', 'native/CMakeLists.txt', 'meson.build', 'App.sln', 'Lib/Lib.fsproj', 'mix.exs', 'packages.config']) {
      expect(isManifestPath(path), path).toBe(true);
    }
  });

  it('a plain source file is no manifest', () => {
    for (const path of ['src/index.ts', 'package.json.bak', 'lib/setup.py.orig']) expect(isManifestPath(path), path).toBe(false);
  });

  it('regression: an ecosystem file in any letter case is a manifest, as the /i list matched', () => {
    for (const path of ['web/Package.JSON', 'CARGO.TOML', 'svc/GO.MOD', 'App/App.CSPROJ', 'Requirements.txt']) expect(isManifestPath(path), path).toBe(true);
  });

  it('selectEvidence ranks a newly recognised manifest in the top tier', () => {
    const tree: RepoTreeEntry[] = [
      { path: 'Package.swift', type: 'file', bytes: 100 },
      { path: 'src/big.swift', type: 'file', bytes: 9000 },
    ];
    const picked = selectEvidence(tree, { maxFiles: 10, maxTokens: 100_000 });
    expect(picked.find((f) => f.path === 'Package.swift')?.priority).toBe(3);
    expect(picked.find((f) => f.path === 'src/big.swift')?.priority).toBe(1);
  });
});
