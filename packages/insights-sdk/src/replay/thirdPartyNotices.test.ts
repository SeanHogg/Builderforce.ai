/** The licences of the third-party code in the recorder and the player: complete, served, packed and named by the bundles. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  LICENSE_BANNER,
  NOTICES_KEY,
  THIRD_PARTY_BANNER,
  THIRD_PARTY_BUNDLES,
  noticesProblem,
  readNotices,
} from '../../scripts/license-banner.mjs';
import { thirdPartyNotices, thirdPartyProblems } from '../../scripts/third-party-plugin.mjs';

// `testPath`, not `import.meta.url`: see emitAssets.test.ts.
const root = path.resolve(path.dirname(expect.getState().testPath!), '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const notices = readNotices(root);

/** The copyright line each upstream licence carries. */
const UPSTREAM = {
  rrweb: 'Copyright (c) 2018 Contributors (https://github.com/rrweb-io/rrweb/graphs/contributors)',
  postcss: 'Copyright 2013 Andrey Sitnik <andrey@sitnik.ru>',
  nanoid: 'Copyright 2017 Andrey Sitnik <andrey@sitnik.ru>',
  picocolors: 'Copyright (c) 2021 Alexey Raspopov, Kostiantyn Denysov, Anton Verinov',
  'base64-arraybuffer': 'Copyright (c) 2012 Niklas von Hertzen',
  mitt: 'Copyright (c) 2021 Jason Miller',
  '@xstate/fsm': 'Copyright (c) 2015 David Khourshid',
  tslib: 'Copyright (c) Microsoft Corporation.',
};

describe('third-party notices', () => {
  for (const [name, copyright] of Object.entries(UPSTREAM)) {
    it(`regression: the notices carry ${name}'s copyright line, and fail without it`, () => {
      // regression: recorder.js and player.js shipped this code under our copyright line alone.
      expect(notices.split('\n')).toContain(copyright);
      expect(noticesProblem(notices)).toBeNull();
      expect(noticesProblem(notices.replace(`${copyright}\n`, ''))).toMatch(/not the pinned text/);
    });
  }

  it('regression: bundled code without a section, or in a bundle that does not name the notices, fails the build', () => {
    const packages = new Map([['rrweb', null]]);
    expect(thirdPartyProblems({ entryName: 'recorder', declared: true, packages, notices })).toEqual([]);
    expect(thirdPartyProblems({ entryName: 'embed', declared: false, packages, notices })).toEqual([
      'embed: bundles rrweb; add it to THIRD_PARTY_BUNDLES',
    ]);
    expect(thirdPartyProblems({ entryName: 'recorder', declared: true, packages: new Map([['left-pad', null]]), notices })).toEqual([
      'recorder: bundles left-pad, which has no section in THIRD_PARTY_NOTICES',
    ]);
    expect(thirdPartyProblems({ entryName: 'embed', declared: false, packages: new Map(), notices })).toEqual([]);
  });

  it('regression: the plugin reads the bundled packages from the metafile, down to those inside rrweb', () => {
    /** Runs the plugin on a finished build that bundled `input`. */
    const run = (declared: boolean, input: string) => {
      let onEnd: (result: object) => { errors: { text: string }[] };
      const build = { initialOptions: { absWorkingDir: root }, onEnd: (callback: typeof onEnd) => { onEnd = callback; } };
      thirdPartyNotices({ root, entryName: 'x', declared }).setup(build);
      return onEnd!({ errors: [], metafile: { outputs: { 'x.js': { inputs: { [input]: { bytesInOutput: 1 } } } } } }).errors.map(({ text }) => text);
    };
    expect(run(true, 'node_modules/rrweb/dist/rrweb.js')).toEqual([]);
    expect(run(false, 'node_modules/rrweb/dist/rrweb.js').join()).toMatch(/^x: bundles .*mitt.*postcss.*rrweb.*; add it to THIRD_PARTY_BUNDLES$/);
    expect(run(false, 'src/replay/embed.ts')).toEqual([]);
  });

  it('regression: the bundles name the file that is served beside them and packed for npm', () => {
    expect(THIRD_PARTY_BUNDLES).toEqual(['recorder', 'player']);
    expect(THIRD_PARTY_BANNER.startsWith(`${LICENSE_BANNER}\n/*! `)).toBe(true);
    expect(THIRD_PARTY_BANNER).toContain(`https://cdn.builderforce.ai/${NOTICES_KEY}`);
    expect(JSON.parse(read('package.json')).files).toContain('THIRD_PARTY_NOTICES');
    expect(read('tsup.config.ts')).toContain('thirdPartyNotices({ root, entryName, declared: thirdParty })');
    expect(read('scripts/emit-assets.mjs')).toContain('writeFileSync(join(out, NOTICES_KEY), readNotices(root))');
    expect(read('scripts/check-cdn-layout.mjs')).toContain("noticesProblem(readFileSync(notices, 'utf8'))");
  });
});
