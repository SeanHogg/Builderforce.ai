// The split browser bundle exposes Babel's CommonJS module as default only.
// A static named re-export lets the bundler resolve interop inside the lazy chunk.
export { parse } from "@babel/parser";
