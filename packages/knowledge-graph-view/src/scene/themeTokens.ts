/**
 * The view's colour TOKENS as pure data: `--kg-*`, each falling back to an existing shared token (`--bf-*`, the
 * brain-ui palette every host already defines — the web app, the VS Code webview and Rovr). No React, no DOM: the
 * compute worker (`stage/tones.ts`, paint and placement tasks) imports this, and `themeColors.ts` resolves it in the
 * DOM. Keep it free of imports.
 */

/** token → the existing token it falls back to. */
export const KG_TOKENS = {
    bg: ['--kg-bg', '--bf-surface'],
    panel: ['--kg-panel', '--bf-surface-2'],
    panel2: ['--kg-panel2', '--bf-surface-2'],
    text: ['--kg-text', '--bf-text'],
    muted: ['--kg-muted', '--bf-text-muted'],
    border: ['--kg-border', '--bf-border'],
    accent: ['--kg-accent', '--bf-accent'],
    accentSoft: ['--kg-accent-soft', '--bf-accent-soft'],
    onAccent: ['--kg-on-accent', '--bf-on-accent'],
    nodeFile: ['--kg-node-file', '--bf-accent'],
    nodeSection: ['--kg-node-section', '--bf-link'],
    nodeSymbol: ['--kg-node-symbol', '--bf-text-secondary'],
    nodeEntity: ['--kg-node-entity', '--bf-success'],
    nodeClaim: ['--kg-node-claim', '--bf-warning'],
    nodeFact: ['--kg-node-fact', '--bf-danger'],
    nodeMissing: ['--kg-node-missing', '--bf-danger'],
    // The file-category hues (PRD 38's redundant encoding): a file node reads its category from
    // `./fileCategory`, and each category gets one tone. They fall back to the existing `--bf-*`
    // palette so a host that defines no `--kg-cat-*` still gets a distinct, coherent hue per category.
    catSource: ['--kg-cat-source', '--bf-accent'],
    catTest: ['--kg-cat-test', '--bf-link'],
    catDoc: ['--kg-cat-doc', '--bf-text-secondary'],
    catConfig: ['--kg-cat-config', '--bf-warning'],
    catStyle: ['--kg-cat-style', '--bf-danger'],
    catData: ['--kg-cat-data', '--bf-success'],
    catOther: ['--kg-cat-other', '--bf-text-muted'],
    // The 1138 area nodes: a visible tone, distinct from the `plane` background surface (`--bf-surface-2`).
    nodeArea: ['--kg-node-area', '--bf-border-strong'],
    edge: ['--kg-edge', '--bf-border-strong'],
    violation: ['--kg-violation', '--bf-danger'],
    cycle: ['--kg-cycle', '--bf-warning'],
    // The file an anti-pattern's offender reaches into (the Tower highlight's amber).
    partner: ['--kg-partner', '--bf-warning'],
    duplicate: ['--kg-duplicate', '--bf-warning'],
    contradicts: ['--kg-contradicts', '--bf-danger'],
    agrees: ['--kg-agrees', '--bf-success'],
    stale: ['--kg-stale', '--bf-text-muted'],
    unused: ['--kg-unused', '--bf-text-muted'],
    changed: ['--kg-changed', '--bf-accent'],
    // Compare (PRD 43 C5): what a diff paints a mark that is new or gone; "changed" above is the third.
    diffAdded: ['--kg-diff-added', '--bf-success'],
    diffRemoved: ['--kg-diff-removed', '--bf-danger'],
    plane: ['--kg-plane', '--bf-surface-2'],
    warnBg: ['--kg-warn-bg', '--bf-warning-bg'],
    errorText: ['--kg-error', '--bf-danger'],
    // The tower camera's pipe underlay (a step above the page) and the translucent shadow under a tower.
    raise: ['--kg-raise', '--bf-border'],
    scrim: ['--kg-scrim', '--bf-border-strong'],
    // The darker side face of a tower (the design's `rgba(0,0,0,.22)`, a shade over whatever the body's fill is).
    towerSide: ['--kg-tower-side', '--bf-border-strong'],
    // The 5-step severity ramp (1 clean … 5 worst) and the line palette of the transit map.
    sev1: ['--kg-sev-1', '--bf-success'],
    sev2: ['--kg-sev-2', '--bf-success'],
    sev3: ['--kg-sev-3', '--bf-warning'],
    sev4: ['--kg-sev-4', '--bf-warning'],
    sev5: ['--kg-sev-5', '--bf-danger'],
    line1: ['--kg-line-1', '--bf-accent'],
    line2: ['--kg-line-2', '--bf-text-secondary'],
    line3: ['--kg-line-3', '--bf-link'],
    line4: ['--kg-line-4', '--bf-text-secondary'],
    line5: ['--kg-line-5', '--bf-success'],
    line6: ['--kg-line-6', '--bf-warning'],
    line7: ['--kg-line-7', '--bf-danger'],
    line8: ['--kg-line-8', '--bf-text-muted'],
    // The surface's heat ramp (w1 quiet … w5 hot) and its four route hues (l1..l4).
    w1: ['--kg-w-1', '--bf-border'],
    w2: ['--kg-w-2', '--bf-accent'],
    w3: ['--kg-w-3', '--bf-warning'],
    w4: ['--kg-w-4', '--bf-warning'],
    w5: ['--kg-w-5', '--bf-danger'],
    l1: ['--kg-l-1', '--bf-accent'],
    l2: ['--kg-l-2', '--bf-success'],
    l3: ['--kg-l-3', '--bf-text-secondary'],
    l4: ['--kg-l-4', '--bf-warning'],
    // Architecture layer bands.
    bandEntry: ['--kg-band-entry', '--bf-accent'],
    bandPresentation: ['--kg-band-presentation', '--bf-accent'],
    bandApplication: ['--kg-band-application', '--bf-text-secondary'],
    bandDomain: ['--kg-band-domain', '--bf-success'],
    bandInfrastructure: ['--kg-band-infrastructure', '--bf-warning'],
    bandData: ['--kg-band-data', '--bf-warning'],
    bandOther: ['--kg-band-other', '--bf-text-muted'],
    // The 3D stage's own palette (the design's `--s-*`): a level's floor plate and the room inside a shape, the lighter
    // top of a box / warn box / drum, the puck (a method), the drum (a store), the hall bars and the lit / selected accents.
    floor: ['--kg-s-floor', '--bf-surface'],
    room: ['--kg-s-room', '--bf-surface-2'],
    nodeTop: ['--kg-s-node-top', '--bf-border-strong'],
    warnTop: ['--kg-s-warn-top', '--bf-warning'],
    puck: ['--kg-s-puck', '--bf-text-secondary'],
    store: ['--kg-s-store', '--bf-success'],
    storeTop: ['--kg-s-store-top', '--bf-success'],
    hall: ['--kg-s-hall', '--bf-border'],
    lit: ['--kg-s-lit', '--bf-accent'],
    sel: ['--kg-s-sel', '--bf-text'],
    plaza: ['--stage-plaza', '--bf-surface-2'],
    district: ['--stage-district', '--bf-surface-2'],
    envelope: ['--stage-envelope', '--bf-surface'],
    grid: ['--stage-grid', '--bf-border'],
    road: ['--stage-road', '--bf-border'],
    worldWall: ['--stage-wall', '--bf-border-strong'],
    roomFloor: ['--stage-room-floor', '--bf-surface-2'],
    worldAccent: ['--stage-accent', '--bf-accent'],
} as const satisfies Record<string, readonly [string, string]>;

export type ThemeTone = keyof typeof KG_TOKENS;
export type ThemeColors = Record<ThemeTone, string>;

/**
 * The World's palette (the mockup's, dark and light, in `@builderforce/design-system/tokens.css`): its OWN table,
 * never part of {@link KG_TOKENS}. Every `KG_TOKENS` tone is a slot in the marks' fixed-size palette uniform
 * (`stage/tones.ts`), and the world's scene objects (ground, lights, buildings, figures) are not marks, so they must
 * not spend palette slots. Resolve it with `readWorldColors` / `useWorldColors`, or `worldCssVar` in DOM chrome
 * (`./themeColors`).
 */
export const WORLD_TOKENS = {
    // The scene background and fog, the ground and the navy ring round the plaza, the hemisphere light, a building and its roof.
    worldBg: ['--stage-bg', '--bf-surface'],
    sky: ['--stage-sky', '--bf-surface'],
    fog: ['--stage-fog', '--bf-surface'],
    ground: ['--stage-ground', '--bf-surface'],
    groundRing: ['--stage-ground-ring', '--bf-surface-2'],
    lightSky: ['--stage-light-sky', '--bf-on-accent'],
    lightGround: ['--stage-light-ground', '--bf-text-muted'],
    buildingBody: ['--stage-building-body', '--bf-surface'],
    roof: ['--stage-roof', '--bf-accent'],
    worldFocus: ['--stage-focus', '--bf-accent'],
    // The places' built materials (posts, roofs, plinths, steel, a rocket's white): the mockup's fixed greys, the same in
    // both themes. A landmark paints with these, never with the ground / plaza / wall roles (`landmarkTones`).
    placeTrim: ['--stage-place-trim', '--bf-text-muted'],
    placeSlate: ['--stage-place-slate', '--bf-border-strong'],
    placeDark: ['--stage-place-dark', '--bf-surface-2'],
    placeCabinet: ['--stage-place-cabinet', '--bf-surface-2'],
    placeBody: ['--stage-place-body', '--bf-text-muted'],
    placePlinth: ['--stage-place-plinth', '--bf-text-muted'],
    placeSteel: ['--stage-place-steel', '--bf-text-secondary'],
    placeTank: ['--stage-place-tank', '--bf-text-secondary'],
    placePale: ['--stage-place-pale', '--bf-text-secondary'],
    placeWhite: ['--stage-place-white', '--bf-on-accent'],
    placePost: ['--stage-place-post', '--bf-text-muted'],
    // A kiosk's paper screen (the Insights page): white in both themes.
    paper: ['--stage-paper', '--bf-on-accent'],
    paperInk: ['--stage-paper-ink', '--bf-text'],
    paperRule: ['--stage-paper-rule', '--bf-border'],
    paperBar: ['--stage-paper-bar', '--bf-accent-soft'],
    paperAccent: ['--stage-paper-accent', '--bf-accent'],
    // The ORDERED per-site and per-agent sets. Index them with `siteColour` / `agentColour` below, never by name.
    site1: ['--stage-site-1', '--bf-accent'],
    site2: ['--stage-site-2', '--bf-accent'],
    site3: ['--stage-site-3', '--bf-accent'],
    site4: ['--stage-site-4', '--bf-accent'],
    site5: ['--stage-site-5', '--bf-accent'],
    site6: ['--stage-site-6', '--bf-accent'],
    agent1: ['--stage-agent-1', '--bf-accent'],
    agent2: ['--stage-agent-2', '--bf-accent'],
    agent3: ['--stage-agent-3', '--bf-accent'],
    agent4: ['--stage-agent-4', '--bf-accent'],
    agent5: ['--stage-agent-5', '--bf-accent'],
    agent6: ['--stage-agent-6', '--bf-accent'],
    agent7: ['--stage-agent-7', '--bf-accent'],
    // The colour of each area, worn by the agents that work for it.
    areaIdea: ['--stage-idea', '--bf-accent'],
    areaMake: ['--stage-make', '--bf-accent'],
    areaRun: ['--stage-run', '--bf-accent'],
    areaMeasure: ['--stage-measure', '--bf-accent'],
    areaReach: ['--stage-reach', '--bf-accent'],
    // The island: the sea inwards to the sand and the grass (`terrain/groundMesh.ts`), then what grows and stands on it.
    seaDeep: ['--stage-sea-deep', '--bf-surface'],
    sea: ['--stage-sea', '--bf-surface-2'],
    shallows: ['--stage-shallows', '--bf-surface-2'],
    foam: ['--stage-foam', '--bf-border'],
    sandWet: ['--stage-sand-wet', '--bf-surface-2'],
    sand: ['--stage-sand', '--bf-surface-2'],
    meadow: ['--stage-meadow', '--bf-surface-2'],
    pine: ['--stage-pine', '--bf-success'],
    bark: ['--stage-bark', '--bf-text-muted'],
    lampLight: ['--stage-lamp-light', '--bf-warning'],
    // My account's ground and buildings; the five towns wear their area's colour.
    account: ['--stage-account', '--bf-accent'],
} as const satisfies Record<string, readonly [string, string]>;

export type WorldTone = keyof typeof WORLD_TOKENS;
export type WorldColors = Record<WorldTone, string>;

/** The per-site set, in token order (`--stage-site-1..6`). */
export const SITE_TONES = ['site1', 'site2', 'site3', 'site4', 'site5', 'site6'] as const satisfies readonly WorldTone[];
/** The agent palette, in token order (`--stage-agent-1..7`). */
export const AGENT_TONES = ['agent1', 'agent2', 'agent3', 'agent4', 'agent5', 'agent6', 'agent7'] as const satisfies readonly WorldTone[];

/** Every tone an agent can wear, by `agentColourSlot`: the palette, then one per area (the order of `AGENT_COLOUR_SLOTS`). */
export const AGENT_SLOT_TONES = [...AGENT_TONES, 'areaIdea', 'areaMake', 'areaRun', 'areaMeasure', 'areaReach'] as const satisfies readonly WorldTone[];

export type SiteTone = (typeof SITE_TONES)[number];
export type AgentTone = (typeof AGENT_TONES)[number];
export type AgentSlotTone = (typeof AGENT_SLOT_TONES)[number];

/** A deterministic slot in an ordered set: any index (negative, fractional, huge) wraps into `0..length-1`. */
function slot(index: number, length: number): number {
    const whole = Number.isFinite(index) ? Math.trunc(index) : 0;
    return ((whole % length) + length) % length;
}

/** The tone of the `index`th site (0-based, wrapping). DOM chrome passes it to `worldCssVar`. */
export function siteTone(index: number): SiteTone {
    return SITE_TONES[slot(index, SITE_TONES.length)]!;
}

/** The tone of the `index`th agent (0-based, wrapping). DOM chrome passes it to `worldCssVar`. */
export function agentTone(index: number): AgentTone {
    return AGENT_TONES[slot(index, AGENT_TONES.length)]!;
}

/** The `index`th site's resolved colour from a world reading (`readWorldColors` / `useWorldColors`). */
export function siteColour(index: number, colors: Pick<WorldColors, SiteTone>): string {
    return colors[siteTone(index)];
}

/** The `index`th agent's resolved colour from a world reading (`readWorldColors` / `useWorldColors`). */
export function agentColour(index: number, colors: Pick<WorldColors, AgentTone>): string {
    return colors[agentTone(index)];
}
