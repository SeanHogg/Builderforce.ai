/**
 * MediaRenderContainerDO — the Cloudflare Container that renders a canvas video
 * timeline to MP4 with ffmpeg (image at `api/media-render`). Paid plans only: it
 * is what lets a movie finish with the browser tab closed.
 *
 * `MediaJobDO` POSTs the resolved render request (fetchable URLs, never tenant
 * credentials) to `/render` and receives the MP4 bytes in the response; the job
 * stores them in the tenant's R2. One instance per job
 * (`idFromName('media-render:<jobId>')`).
 *
 * Port, internet access (the renderer downloads each clip from its public URL), the
 * error hook and the minute recorder are {@link ManagedContainerDO}'s.
 */
import { ManagedContainerDO } from './ManagedContainerDO';

export class MediaRenderContainerDO extends ManagedContainerDO {
  protected readonly containerKind = 'media-render';

  /** A render is one-shot per job; a short keep-warm window bounds idle billing. */
  sleepAfter = '2m';
}
