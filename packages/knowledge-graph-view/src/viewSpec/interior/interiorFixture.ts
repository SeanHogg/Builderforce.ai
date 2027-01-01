/** Test fixtures: a campaign of three parts (one of them another board object, one with parts of its own), and its host source. */
import type { ObjectAnatomyReading } from '@builderforce/creation-canvas-contract';
import type { InteriorSource } from './interiorSource';

const say = (literal: string) => ({ literal });

export const CAMPAIGN: ObjectAnatomyReading = {
    parts: [
        { id: 'subject', name: say('Subject'), icon: 'text', filled: false, edit: { field: 'subject' } },
        { id: 'page', name: say('Landing page'), icon: 'page', detail: say('Shop'), filled: true, objectId: 'site', edit: { objectId: 'site' } },
        { id: 'audience', name: say('Audience'), icon: 'people', filled: true, children: [
            { id: 'audience:vip', name: say('Regulars'), icon: 'people', filled: true },
        ] },
    ],
    flow: {
        nodes: [
            { id: 'sender', label: say('Sender'), kind: 'participant', partId: 'subject' },
            { id: 'reader', label: say('Reader'), kind: 'participant', partId: 'audience' },
            { id: 'visit', label: say('Visit'), kind: 'participant', objectId: 'site' },
        ],
        edges: [
            { from: 'sender', to: 'reader', kind: 'sends', measure: { state: 'measured', count: 0 } },
            { from: 'reader', to: 'visit', kind: 'visits', measure: { state: 'not_measured' } },
        ],
    },
    checks: [
        { rule: 'subject', state: 'fail', label: say('It has a subject'), partId: 'subject' },
        { rule: 'sender', state: 'unknown', label: say('The sender is verified') },
        { rule: 'page', state: 'pass', label: say('It links to a page'), partId: 'page' },
        { rule: 'short', state: 'fail', advisory: true, label: say('The subject is short'), partId: 'audience:vip' },
    ],
    state: 'ready',
} as unknown as ObjectAnatomyReading;

const SITE = { parts: [], flow: { nodes: [], edges: [] }, checks: [], state: 'ready' } as unknown as ObjectAnatomyReading;

/** The campaign stands at `object:mail`, the page it links to at `object:site`. */
export function campaignSource(over: Partial<InteriorSource> = {}): InteriorSource {
    return {
        can: (place) => place === 'object:mail' || place === 'object:site',
        read: (place) => (place === 'object:mail' ? { name: 'Spring mail', anatomy: CAMPAIGN } : place === 'object:site' ? { name: 'Shop', anatomy: SITE } : null),
        placeOf: (object) => (object === 'site' || object === 'mail' ? `object:${object}` : null),
        translate: (key, values) => [key.slice(key.indexOf('.') + 1), ...Object.values(values ?? {})].join(' '),
        locale: 'en',
        ...over,
    };
}
