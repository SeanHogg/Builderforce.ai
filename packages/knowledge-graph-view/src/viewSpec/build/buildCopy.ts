/** What Build says about the ground and what came of a step: part of the shell's one table (`AgentWorldCopy`). The bar's own words are its host's. */
export const BUILD_COPY_EN = {
    buildOverlapsObject: 'Overlaps another object',
    buildOverlapsDecor: 'Overlaps a decoration',
    buildFull: 'The World has as many of these as it can hold. Remove one first.',
    buildLocked: 'Unlock selected objects to move them',
    buildOutside: 'Moved outside sessions',
    buildBoat: 'A boat stays on the water',
    buildPier: 'The pier stays at the beach',
    buildChanged: 'Somebody changed this meanwhile, so it stays as they left it',
    buildDecoration: 'the decoration',
};

export type BuildCopy = Record<keyof typeof BUILD_COPY_EN, string>;
