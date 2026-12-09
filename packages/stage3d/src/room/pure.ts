/**
 * The room's PURE half — seating arithmetic, palettes and the speech excerpt. No React,
 * no three.js: hosts' plain logic (and their node-environment tests) import it from
 * `@builderforce/stage3d/pure` without loading a renderer.
 */
export * from './roomSeating';
export { ROOM_SPEECH_MAX_CHARS, speechExcerpt, type RoomSpeech } from './speechExcerpt';
