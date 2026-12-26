/**
 * One part's request body, owned by `uploadPart` from arrival to its end: nothing touches it until
 * {@link PartBody.open} (called once the slot is reserved), and {@link PartBody.discard} releases it on
 * every other way out, whether it was never opened, is half read, or sits unread in a failed store.
 *
 * THE WRITER FENCE. R2 keeps the part stored last under a number and stores one only when its whole
 * body arrived. So the body's LAST bytes are held back until `stillOwner` says this writer still holds
 * the slot (and renews its reservation, in the same statement). A writer that was taken over never
 * sends them: its part is never stored, and cannot replace the one its successor committed. Nothing is
 * held but the last chunk, and no transaction is open while the bytes stream.
 * WHATWG streams only.
 */
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { keepHead, type KeptHead } from './keepHead';

export interface OpenPart {
  /** The declared length: the fence stands before the byte that completes it. */
  bytes: number;
  /** Keep the body's first `headBytes` (part 1's header), or 0 for none. */
  headBytes: number;
  /** Atomically: this writer still holds the slot, and holds it anew from now. */
  stillOwner: () => Promise<boolean>;
}

export class PartBody {
  private readonly transfer = new AbortController();
  private opened = false;
  private discarded = false;
  private kept: KeptHead | null = null;
  private lost = false;

  constructor(private readonly body: ReadableStream<Uint8Array>) {}

  /** The bytes to store, fenced. Locks the request's body. */
  open({ bytes, headBytes, stillOwner }: OpenPart): ReadableStream<Uint8Array> {
    this.opened = true;
    this.kept = headBytes > 0 ? keepHead(this.body, headBytes) : null;
    let seen = 0;
    let confirmed = false;
    const fence = new TransformStream<Uint8Array, Uint8Array>({
      transform: async (chunk, controller) => {
        seen += chunk.byteLength;
        if (!confirmed && seen >= bytes) {
          if (!(await stillOwner())) {
            this.lost = true;
            throw new Error('the part was taken over before its last bytes were sent');
          }
          confirmed = true;
        }
        controller.enqueue(chunk);
      },
    });
    return (this.kept?.body ?? this.body).pipeThrough(fence, { signal: this.transfer.signal });
  }

  /** The kept header, or null when none was asked for. */
  head(): Uint8Array | null {
    return this.kept?.head() ?? null;
  }

  /** True once the fence refused this writer: the store failed for that reason, and holds nothing of it. */
  get superseded(): boolean {
    return this.lost;
  }

  /** Give the body up: its source is cancelled and any stream still reading it fails. Never throws; a second call does nothing. */
  discard(reason: string): void {
    if (this.discarded) return;
    this.discarded = true;
    if (this.opened) {
      // The body is locked by the chain, so it is cancelled through it. Nothing happens to one that ended.
      this.transfer.abort(new Error(reason));
      return;
    }
    this.body.cancel(reason).catch((err: unknown) => {
      reportCaughtError(err, { source: 'modelArtifacts.chunkedUpload', operation: 'discardPartBody', level: 'warning' });
    });
  }
}
