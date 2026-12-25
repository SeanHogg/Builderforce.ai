/** The licence comment every `<script>` bundle starts with: one line, our notice, and wired into the build. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LICENSE_BANNER } from '../../scripts/license-banner.mjs';

// `testPath`, not `import.meta.url`: see emitAssets.test.ts.
const root = path.resolve(path.dirname(expect.getState().testPath!), '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');

describe('licence banner', () => {
  it('is one `/*!` comment carrying the copyright line of LICENSE', () => {
    expect(LICENSE_BANNER).toMatch(/^\/\*! [^\n]* \*\/$/);
    const copyright = /^Copyright .*$/m.exec(read('LICENSE'))![0].trim();
    expect(LICENSE_BANNER).toContain(copyright);
    expect(LICENSE_BANNER).toContain('MIT License');
  });

  it('regression: every script bundle is built with it, and the CDN check requires it', () => {
    // regression: the CDN files carried no licence notice at all.
    expect(read('tsup.config.ts')).toContain('banner: { js: LICENSE_BANNER }');
    expect(read('scripts/check-cdn-layout.mjs')).toContain('startsWith(LICENSE_BANNER)');
  });
});
