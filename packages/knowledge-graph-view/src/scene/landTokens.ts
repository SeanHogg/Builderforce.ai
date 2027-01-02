/**
 * The island's colours as tokens: the sea inwards to the sand and the meadow (`stage/world/terrain/shoreBands.ts`), then what grows
 * and stands on it (`sceneryPieces.ts`). Part of `WORLD_TOKENS`. The design draws its island in the same colours in both themes: the
 * fog and the light make the night. Pure data.
 */
export const LAND_TOKENS = {
    // The ground, from the open sea inland: one tone for each band.
    seaDeep: ['--stage-sea-deep', '--bf-surface'],
    sea: ['--stage-sea', '--bf-surface-2'],
    seaBright: ['--stage-sea-bright', '--bf-surface-2'],
    shallows: ['--stage-shallows', '--bf-surface-2'],
    surf: ['--stage-surf', '--bf-border'],
    foam: ['--stage-foam', '--bf-border'],
    sandWet: ['--stage-sand-wet', '--bf-surface-2'],
    sand: ['--stage-sand', '--bf-surface-2'],
    sandDry: ['--stage-sand-dry', '--bf-surface-2'],
    dune: ['--stage-dune', '--bf-surface-2'],
    meadowEdge: ['--stage-meadow-edge', '--bf-surface-2'],
    meadow: ['--stage-meadow', '--bf-surface-2'],
    meadowMid: ['--stage-meadow-mid', '--bf-surface-2'],
    meadowDeep: ['--stage-meadow-deep', '--bf-surface-2'],
    woodland: ['--stage-woodland', '--bf-surface'],
    // What lies on it: tufts of grass, pebbles on the sand, light on the water.
    tuft: ['--stage-tuft', '--bf-success'],
    tuftDeep: ['--stage-tuft-deep', '--bf-success'],
    pebble: ['--stage-pebble', '--bf-border'],
    glint: ['--stage-glint', '--bf-border'],
    glintDeep: ['--stage-glint-deep', '--bf-border'],
    // The pines, in two palettes of three tiers, and the palms.
    pineDeep: ['--stage-pine-deep', '--bf-success'],
    pine: ['--stage-pine', '--bf-success'],
    pineLight: ['--stage-pine-light', '--bf-success'],
    firDeep: ['--stage-fir-deep', '--bf-success'],
    fir: ['--stage-fir', '--bf-success'],
    firLight: ['--stage-fir-light', '--bf-success'],
    pineShade: ['--stage-pine-shade', '--bf-border'],
    bark: ['--stage-bark', '--bf-text-muted'],
    palmDeep: ['--stage-palm-deep', '--bf-success'],
    palmLeaf: ['--stage-palm-leaf', '--bf-success'],
    palmBark: ['--stage-palm-bark', '--bf-text-muted'],
    palmShade: ['--stage-palm-shade', '--bf-border'],
    // The beach: rocks, the pier, parasols with their loungers, and the boats.
    rock: ['--stage-rock', '--bf-text-muted'],
    rockLight: ['--stage-rock-light', '--bf-text-secondary'],
    plank: ['--stage-plank', '--bf-text-muted'],
    plankLight: ['--stage-plank-light', '--bf-text-secondary'],
    pile: ['--stage-pile', '--bf-text-muted'],
    parasolCoral: ['--stage-parasol-coral', '--bf-danger'],
    parasolRed: ['--stage-parasol-red', '--bf-danger'],
    parasolBlue: ['--stage-parasol-blue', '--bf-accent'],
    parasolPole: ['--stage-parasol-pole', '--bf-text-muted'],
    lounger: ['--stage-lounger', '--bf-on-accent'],
    hull: ['--stage-hull', '--bf-on-accent'],
    mast: ['--stage-mast', '--bf-text-muted'],
    sail: ['--stage-sail', '--bf-on-accent'],
    sailStripe: ['--stage-sail-stripe', '--bf-warning'],
    // The roads between the towns.
    townRoad: ['--stage-town-road', '--bf-surface-2'],
    townRoadEdge: ['--stage-town-road-edge', '--bf-border-strong'],
    townRoadDash: ['--stage-town-road-dash', '--bf-text-muted'],
} as const satisfies Record<string, readonly [string, string]>;
