import { parse } from '@babel/parser';
import { describe, expect, it } from 'vitest';
import { slashPath, toFileUrl } from './paths.js';
import { relativeTraceFile } from './traceFilter.js';
import { vitestEntryBeside, vitestWrapperConfig } from './vitestWrapper.js';

const base = {
    vitestConfigModule: 'C:\\proj\\node_modules\\vitest\\dist\\config.js',
    pluginModule: 'C:\\ext\\out\\traceRecorderVitest.mjs',
    setupModule: 'C:\\ext\\out\\traceRecorderSetup.mjs',
};

describe('vitestWrapperConfig', () => {
    it('merges the recorder plugin and setup file into the project config, everything by absolute path', () => {
        const text = vitestWrapperConfig({ ...base, userConfig: 'C:\\proj\\pkg\\vitest.config.ts' });
        expect(text).toContain('import { mergeConfig } from "C:/proj/node_modules/vitest/dist/config.js";');
        expect(text).toContain('import { builderforceTrace } from "C:/ext/out/traceRecorderVitest.mjs";');
        expect(text).toContain('import * as userModule from "C:/proj/pkg/vitest.config.ts";');
        expect(text).not.toContain('file:');
        expect(text).not.toContain("from 'vitest");
        expect(text).toContain("typeof exported === 'function' ? await exported(env) : await exported");
        expect(text).toContain("{ mode: 'test', command: 'serve' }");
        expect(text).toContain('export default mergeConfig(user, {');
        expect(text).toContain('plugins: [builderforceTrace()]');
        expect(text).toContain('setupFiles: ["C:/ext/out/traceRecorderSetup.mjs"]');
    });

    it('hands the setup file the project\'s own vitest entry', () => {
        expect(vitestEntryBeside('C:\\proj\\node_modules\\vitest\\dist\\config.cjs')).toBe('C:/proj/node_modules/vitest/dist/index.js');
        expect(vitestWrapperConfig({ ...base, userConfig: null })).toContain('process.env.BUILDERFORCE_TRACE_VITEST = "C:/proj/node_modules/vitest/dist/index.js";');
    });

    it('stands alone when the project has no config', () => {
        const text = vitestWrapperConfig({ ...base, userConfig: null });
        expect(text).not.toContain('userModule');
        expect(text).toContain('const user = {};');
        expect(text).toContain('export default mergeConfig(user, {');
    });

    it('takes a CommonJS or ESM config of any extension', () => {
        for (const ext of ['ts', 'mts', 'cts', 'js', 'mjs', 'cjs']) {
            const text = vitestWrapperConfig({ ...base, userConfig: `/p/vitest.config.${ext}` });
            expect(text).toContain(`import * as userModule from "/p/vitest.config.${ext}";`);
            expect(() => parse(text, { sourceType: 'module', allowAwaitOutsideFunction: true })).not.toThrow();
        }
    });

    it('generates a module that parses', () => {
        const text = vitestWrapperConfig({ ...base, userConfig: 'C:\\p\\vite.config.js' });
        expect(() => parse(text, { sourceType: 'module', allowAwaitOutsideFunction: true })).not.toThrow();
    });
});

describe('paths', () => {
    it('slashPath uses forward slashes and drops a trailing one', () => {
        expect(slashPath('C:\\a\\b\\')).toBe('C:/a/b');
        expect(slashPath('/a/b/')).toBe('/a/b');
    });

    it('toFileUrl is a file: URL with odd characters escaped', () => {
        const url = toFileUrl(process.platform === 'win32' ? 'C:\\ext dir\\p#.mjs' : '/ext dir/p#.mjs');
        expect(url.startsWith('file:///')).toBe(true);
        expect(url).toContain('ext%20dir');
        expect(url).toContain('p%23.mjs');
    });
});

describe('traceFilter: generated code is not recorded', () => {
    const scope = { roots: ['/proj'] };
    it('skips build output, caches, tool state and minified files', () => {
        for (const rel of ['dist/a.js', 'build/a.js', 'out/a.js', '.next/a.js', 'coverage/a.js', '.turbo/a.js', '.cache/a.js', '.builderforce/a.js', 'packages/x/dist/a.js', 'src/vendor.min.js', 'src/vendor.min.mjs']) {
            expect(relativeTraceFile(`/proj/${rel}`, scope), rel).toBeUndefined();
        }
        expect(relativeTraceFile('/proj/src/build.ts', scope)).toBe('src/build.ts');
        expect(relativeTraceFile('/proj/src/dist-utils/a.ts', scope)).toBe('src/dist-utils/a.ts');
    });
});
