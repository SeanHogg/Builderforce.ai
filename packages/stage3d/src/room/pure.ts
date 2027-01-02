/**
 * The room's PURE half — seating arithmetic, palettes and the speech excerpt. No React,
 * no three.js: hosts' plain logic (and their node-environment tests) import it from
 * `@builderforce/stage3d/pure` without loading a renderer.
 */
export * from './roomSeating';
// DOM-only and React-free, so lib code can share the walker's typing gate without a renderer.
export { defaultIsTypingTarget } from '../dom/isTypingTarget';
// The ONE Escape stack, DOM-only: the web app's hook and the shared packages it hosts push onto the same stack.
export { escapeLayerOver, pushEscapeLayer, type EscapeLayerKind } from '../dom/escapeLayers';
// The ONE picked-piece key rule (R turns, Delete removes): the Room designer and the Agent World's Design mode share it.
export { designKeyAction, type DesignKeyAction } from '../dom/designKeys';
export { ROOM_SPEECH_MAX_CHARS, speechExcerpt, type RoomSpeech } from './speechExcerpt';
