/**
 * `@builderforce/stage3d/walk` — walking a scene. The ONLY place `@react-three/rapier`
 * is imported, so a view that never walks never loads the physics engine: import this
 * module lazily (`import('@builderforce/stage3d/walk')`) and take the rapier-free pieces
 * (input, drag look, touch pad) from `@builderforce/stage3d/walk/controls`.
 */
export * from './controls';
export { default as PlayerController, type PlayerControllerProps, type WalkerLook } from './PlayerController';
export { RoomWalk, type RoomWalkProps } from './RoomWalk';
