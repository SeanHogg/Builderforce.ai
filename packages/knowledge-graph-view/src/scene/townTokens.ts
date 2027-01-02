/**
 * The towns' colours (the systems mockup's `TINT`): the plate a town lies on, and the materials its places are built of. A place's
 * own colour is its town's (`areaMake`, `account`, …). Part of `WORLD_TOKENS`; the values are in `design-system/tokens.css`.
 */
export const TOWN_TOKENS = {
    // The plate: its side, its top, and the tile a place stands on.
    townCliff: ['--stage-town-cliff', '--bf-surface'],
    townSlab: ['--stage-town-slab', '--bf-surface-2'],
    townPad: ['--stage-town-pad', '--bf-border-strong'],
    // What the places are built of, from the palest to the darkest.
    townWall: ['--stage-town-wall', '--bf-on-accent'],
    townGrey: ['--stage-town-grey', '--bf-text-secondary'],
    townSlate: ['--stage-town-slate', '--bf-border-strong'],
    townInk: ['--stage-town-ink', '--bf-surface'],
    townLit: ['--stage-town-lit', '--bf-warning'],
    townGold: ['--stage-town-gold', '--bf-warning'],
    townWood: ['--stage-town-wood', '--bf-text-muted'],
    townRed: ['--stage-town-red', '--bf-danger'],
    townGlass: ['--stage-town-glass', '--bf-accent'],
    // The garden of an empty plot.
    townLeaf: ['--stage-town-leaf', '--bf-success'],
    townLeafLight: ['--stage-town-leaf-light', '--bf-success'],
} as const satisfies Record<string, readonly [string, string]>;
