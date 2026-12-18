import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { readHandleTag } from '../../interaction/affordances';
import { kioskTag } from './KioskLayer';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** The module specifiers a source file imports. */
function importsOf(file: string): string[] {
    const source = readFileSync(path.join(HERE, file), 'utf8');
    return [...source.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]!);
}

describe('the kiosk visual and its layer', () => {
    it('regression: the Kiosk visual reads no context and knows no site, handle or caption (the layer and the plates own those)', () => {
        const source = readFileSync(path.join(HERE, 'Kiosk.tsx'), 'utf8');
        expect(source).not.toMatch(/useContext|usePlaceLayer|placeHandle|placeActions|<Html/);
        const imports = importsOf('Kiosk.tsx');
        expect(imports.filter((spec) => /siteContext|usePlaceLayer|placeHandle|worldActivity|@react-three\/drei/.test(spec))).toEqual([]);
    });

    it('regression: the layer tags an app kiosk with its handle, running state and the site’s Run / Publish', () => {
        const row: AgentWorldRow = { id: 'object:app1', title: 'Phone line', landmark: 'app' };
        const placeAction = vi.fn();
        const tag = readHandleTag(kioskTag(row, { run: { 'object:app1': 'running' }, placeAction }))!;
        expect(tag).toMatchObject({ key: 'object:app1', kind: 'app', name: 'Phone line', running: true });
        tag.actions!.run!();
        expect(placeAction).toHaveBeenCalledWith('object:app1', 'stop');
        tag.actions!.publish!();
        expect(placeAction).toHaveBeenCalledWith('object:app1', 'publish');
    });

    it('regression: a kiosk that does not run (the Terminal, a door) carries no running state; no site port ⇒ no actions', () => {
        const tag = readHandleTag(kioskTag({ id: 'canvas:terminal', title: 'Terminal', landmark: 'terminal' }, { run: { 'canvas:terminal': 'running' } }))!;
        expect(tag.key).toBe('canvas:terminal');
        expect(tag.kind).toBe('door');
        expect('running' in tag).toBe(false);
        expect(tag.actions).toBeUndefined();
    });
});
