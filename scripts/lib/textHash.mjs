/** Hashing a text file by its content, not its line endings: a Windows checkout under `core.autocrlf` is the same text. */
import { createHash } from 'node:crypto';

export const foldLineEndings = (text) => text.replaceAll('\r\n', '\n');

/** sha256 (hex) of a text with CRLF folded to LF. */
export const textSha256 = (text) => createHash('sha256').update(foldLineEndings(text), 'utf8').digest('hex');
