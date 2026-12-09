/**
 * The room's PURE half — seating arithmetic, palettes and the speech excerpt. No React,
 * no three.js: hosts' plain logic (and their node-environment tests) import it from
 * `@builderforce/stage3d/pure` without loading a renderer.
 */
export * from './roomSeating';
// DOM-only and React-free, so lib code can share the walker's typing gate without a renderer.
export { defaultIsTypingTarget } from '../dom/isTypingTarget';
export { ROOM_SPEECH_MAX_CHARS, speechExcerpt, type RoomSpeech } from './speechExcerpt';
