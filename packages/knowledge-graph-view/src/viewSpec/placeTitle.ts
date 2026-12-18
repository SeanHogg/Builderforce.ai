import type { AgentWorldCopy, PlaceTab } from './agentWorldTypes';

export const PLACE_COPY = {
    room: 'placeRoom',
    tests: 'placeTests',
    patterns: 'placePatterns',
    api: 'placeApi',
    domains: 'placeDomains',
    fix: 'placeFix',
    simulate: 'placeSimulate',
    preview: 'appPreview',
    files: 'appFiles',
    media: 'appMedia',
    versions: 'appVersions',
    agent: 'appAgent',
    train: 'appTrain',
    state: 'appState',
} as const satisfies Record<PlaceTab, keyof AgentWorldCopy>;
