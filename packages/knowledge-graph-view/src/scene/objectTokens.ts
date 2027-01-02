/**
 * The colours of a board's objects as they stand in the World: the platform under each (`stage/world/field/objects/`), the colour a
 * kind of object wears, and the streets between them. Part of `WORLD_TOKENS`. The design draws them the same in both themes. Pure data.
 */
export const OBJECT_TOKENS = {
    // The platform, from the ground up, and what is the same on every model: a dark screen, paper, pale marks.
    objectBase: ['--stage-object-base', '--bf-surface-2'],
    objectDeck: ['--stage-object-deck', '--bf-surface-2'],
    objectBand: ['--stage-object-band', '--bf-border'],
    objectTop: ['--stage-object-top', '--bf-border-strong'],
    objectInk: ['--stage-object-ink', '--bf-surface-2'],
    objectPaper: ['--stage-object-paper', '--bf-on-accent'],
    objectPale: ['--stage-object-pale', '--bf-on-accent'],
    // The colour of a family of objects; the others wear their area's.
    objectChat: ['--stage-object-chat', '--bf-accent'],
    objectData: ['--stage-object-data', '--bf-accent'],
    objectChart: ['--stage-object-chart', '--bf-accent'],
    objectDocument: ['--stage-object-document', '--bf-accent'],
    objectWebsite: ['--stage-object-website', '--bf-accent'],
    // A connection, drawn as a street.
    streetBed: ['--stage-street-bed', '--bf-border'],
    street: ['--stage-street', '--bf-surface-2'],
    streetEdge: ['--stage-street-edge', '--bf-accent'],
    streetDash: ['--stage-street-dash', '--bf-text-muted'],
    streetArrow: ['--stage-street-arrow', '--bf-accent'],
    /** The dashed line along a session's border. */
    sessionLine: ['--stage-session-line', '--bf-on-accent'],
} as const satisfies Record<string, readonly [string, string]>;
