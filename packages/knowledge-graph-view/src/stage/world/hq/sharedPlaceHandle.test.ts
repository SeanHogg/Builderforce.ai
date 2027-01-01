import { describe, expect, it, vi } from 'vitest';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { AFFORD, readHandleTag } from '../../interaction/affordances';
import { sharedPlaceHandle } from '../placeHandle';
import { rowsIn } from '../placeRegistry';

const places: AgentWorldRow[] = [
    { id: 'canvas:chat', title: 'Chat', landmark: 'hq' },
    { id: 'canvas:board', title: 'Board', landmark: 'board' },
    { id: 'canvas:room', title: 'Room design', landmark: 'hq' },
    { id: 'canvas:ideas', title: 'Ideas', landmark: 'board' },
    { id: 'dock:files', title: 'Files' },
];

describe('one world object standing for several places', () => {
    it('finds the HQ and board rows in the host order', () => {
        expect(rowsIn(places, 'hq').map((r) => r.id)).toEqual(['canvas:chat', 'canvas:room']);
        expect(rowsIn(places, 'board').map((r) => r.id)).toEqual(['canvas:board', 'canvas:ideas']);
    });

    it('is keyed by the first, named for all, and offers an Open for each other one', () => {
        const placeAction = vi.fn();
        const tag = readHandleTag(sharedPlaceHandle(rowsIn(places, 'hq'), { placeAction, run: { 'canvas:room': 'running' } }))!;
        expect(tag.key).toBe('canvas:chat');
        expect(tag.name).toBe('Chat · Room design');
        expect(tag.alsoOpens).toEqual([{ id: 'canvas:room', name: 'Room design' }]);
        expect(tag.running).toBe(true);
        tag.actions!.publish!();
        expect(placeAction).toHaveBeenCalledWith('canvas:chat', 'publish');
    });

    it('carries no further Open when it stands for one place', () => {
        const tag = readHandleTag(sharedPlaceHandle([places[0]!], null))!;
        expect(tag.alsoOpens).toBeUndefined();
        expect(tag.actions).toBeUndefined();
    });

    it('opens a door place as a kiosk does: Open is its verb and its first chip', () => {
        expect(AFFORD.door).toMatchObject({ verb: 'open', bar: ['open', 'enter'] });
    });
});
