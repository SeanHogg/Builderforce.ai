import { describe, expect, it, vi } from 'vitest';
import { WORLD_TOKENS, type WorldColors } from '../../../scene/themeTokens';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { readHandleTag } from '../../interaction/affordances';
import { lotShape } from './lotLayout';
import { lotColours, lotViews, type LotThemeColors } from './lotView';
import lotSource from './WebsiteLot.tsx?raw';
import layerSource from './WebsiteLotLayer.tsx?raw';

const colors: LotThemeColors = { district: '#district', envelope: '#envelope', worldAccent: '#accent', diffAdded: '#added' };
const world = Object.fromEntries(Object.keys(WORLD_TOKENS).map((tone) => [tone, `#${tone}`])) as WorldColors;
const site = (id: string): AgentWorldRow => ({ id, title: id, landmark: 'site' }) as unknown as AgentWorldRow;

describe('a website lot\'s view', () => {
    it('paints the pad, body, roof and beacon from the theme until the world tones are read, then the roof in the site\'s own colour', () => {
        expect(lotColours(0, colors, null)).toEqual({ pad: '#district', body: '#envelope', roof: '#accent', beacon: '#added' });
        expect(lotColours(0, colors, world)).toEqual({ pad: '#district', body: '#buildingBody', roof: '#site1', beacon: '#added' });
        expect(lotColours(1, colors, world).roof).toBe('#site2');
    });

    it('gives each lot, in the host\'s order, its shape from its folder tree and its look from its run state', () => {
        const folders = [{ name: 'pages', files: 3 }];
        const views = lotViews([site('object:a'), site('object:b')], { folders: { 'object:b': folders }, run: { 'object:a': 'running' } }, colors, null);
        expect(views.map((view) => view.row.id)).toEqual(['object:a', 'object:b']);
        expect(views[0]!.shape).toEqual(lotShape(0, undefined));
        expect(views[1]!.shape).toEqual(lotShape(1, folders));
        expect(views[0]!.look.running).toBe(true);
        expect(views[1]!.look.beacon).toBe('off');
    });

    it('regression: the layer tags each lot with its place handle, running state and the site\'s own Run / Publish', () => {
        const placeAction = vi.fn();
        const [running, stopped] = lotViews([site('object:a'), site('object:b')], { run: { 'object:a': 'running' }, placeAction }, colors, world);
        const tag = readHandleTag(running!.handle)!;
        expect(tag.key).toBe('object:a');
        expect(tag.running).toBe(true);
        tag.actions!.run!();
        tag.actions!.publish!();
        expect(placeAction.mock.calls).toEqual([['object:a', 'stop'], ['object:a', 'publish']]);
        readHandleTag(stopped!.handle)!.actions!.run!();
        expect(placeAction).toHaveBeenLastCalledWith('object:b', 'run');
        expect(readHandleTag(lotViews([site('object:c')], {}, colors, world)[0]!.handle)!.actions).toBeUndefined();
        expect(layerSource).toMatch(/userData=\{handle\}/);
    });

    it('regression: the lot visual reads no context, store or site types (the layer reads them and passes narrow props)', () => {
        for (const forbidden of [/useContext\b/, /usePlaceLayer/, /siteContext/, /placeHandle/, /placeActions/, /WorkspaceSite/]) {
            expect(lotSource, String(forbidden)).not.toMatch(forbidden);
        }
        expect(lotSource).not.toMatch(/new BoxGeometry/);
    });
});
