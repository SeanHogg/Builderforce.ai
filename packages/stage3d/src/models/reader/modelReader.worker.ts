/** The worker that reads model files: a thin binding of `readerReply.ts` to this worker's `self`. No logic lives here. */

import { replyTo } from './readerReply';
import type { ReaderIn, ReaderOut } from './readerWorkers';

const scope = self as unknown as { onmessage: ((event: MessageEvent<ReaderIn>) => void) | null; postMessage(message: ReaderOut, transfer?: Transferable[]): void };

scope.onmessage = ({ data }) => replyTo(data, (message, transfer) => scope.postMessage(message, transfer));
