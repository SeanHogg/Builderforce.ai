/**
 * The rule behind `check-do-accept.mjs`: a Durable Object never takes a WebSocket with the
 * raw `.accept()`.
 *
 * `server.accept()` pins the object in memory for as long as a socket is open (its
 * listeners live on the instance), so a room with one idle tab is billed for duration
 * around the clock. `state.acceptWebSocket()` hands the socket to the runtime, which
 * evicts the object between frames (zero-cost-platform §3.2). The base every room stands
 * on is `infrastructure/rooms/HibernatingRoom.ts`.
 */

/** A raw WebSocket accept: `<anything>.accept()` with no arguments. */
const RAW_ACCEPT = /\.accept\(\s*\)/g;

/** A class that is a Durable Object: declared as one, or built on the shared room base. */
const DURABLE_OBJECT = /\b(?:implements\s+DurableObject|extends\s+(?:DurableObject|HibernatingRoom|Container)\b)/;

/** Strip comments so the rule reads CODE, not the prose that explains it. */
export function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' ')).replace(/^[ \t]*\/\/.*$/gm, (line) => ' '.repeat(line.length));
}

/** Whether the source declares a Durable Object class. */
export function isDurableObjectSource(source) {
  return DURABLE_OBJECT.test(stripComments(source));
}

/** 1-based line numbers of every raw `.accept()` in a Durable Object's code; empty for any other file. */
export function findRawAccepts(source) {
  const code = stripComments(source);
  if (!DURABLE_OBJECT.test(code)) return [];
  const lines = [];
  code.split(/\r?\n/).forEach((line, index) => {
    RAW_ACCEPT.lastIndex = 0;
    if (RAW_ACCEPT.test(line)) lines.push(index + 1);
  });
  return lines;
}
