/**
 * The stage's lit surface finishes, as `MeshStandardMaterial` parameters: the World's materials and the room's furniture
 * read them from here, so everything on the stage takes the light the same way. Data only (no three.js).
 */

/** The design's `mat()` (M:1498): matte, a hint of metal. */
export const WORLD_SURFACE = { roughness: 0.75, metalness: 0.04 } as const;

/** The design's bare metal (furniture legs, posts and frames, M:1647). */
export const METAL_SURFACE = { roughness: 0.4, metalness: 0.5 } as const;
