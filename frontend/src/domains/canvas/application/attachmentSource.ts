/**
 * WHERE A RETAINED ATTACHMENT'S BYTES ARE — the one answer every server-side read of a dropped file
 * (`canvas_read_attachment`, `canvas_import_resume`) asks for.
 *
 * An attachment the browser could not read keeps a reference to its bytes (`AttachmentBytesStrategy`),
 * and the reference moves as the bytes do:
 *
 *   sourceFileKey    the workspace's private storage — set once the upload queue has sent them
 *   sourceDataUrl    LEGACY: the bytes inline, on boards from before the device blob store; still read,
 *                    never written
 *   sourceMediaUrl   this device's blob store (`media:<id>`, or its object URL on the open board) — sent
 *                    with the request as a data URL, the server's inline path
 *
 * In that order: the key is the cheapest request and the only one another device can make.
 */

/** The port to this device's blob store: the bytes behind a media URL, `undefined` when they are not here. */
export type AttachmentBytesReader = (mediaUrl: string) => Promise<Blob | undefined>;

export type AttachmentSource = { sourceFileKey: string } | { dataUrl: string };

const RETAINED_SOURCE_FIELDS = ['sourceFileKey', 'sourceDataUrl', 'sourceMediaUrl'] as const;
type RetainedSourceField = (typeof RETAINED_SOURCE_FIELDS)[number];

const field = (data: Record<string, unknown>, key: RetainedSourceField): string | undefined => {
  const value = data[key];
  return typeof value === 'string' && value ? value : undefined;
};

/** Whether an object kept any reference to its file's bytes. */
export function hasAttachmentSource(data: Record<string, unknown>): boolean {
  return RETAINED_SOURCE_FIELDS.some((key) => field(data, key) !== undefined);
}

/** `blob` as a `data:` URL; rejects when the browser cannot read it. */
function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('attachment_bytes_unreadable')));
    reader.onerror = () => reject(reader.error ?? new Error('attachment_bytes_unreadable'));
    reader.readAsDataURL(blob);
  });
}

/** What a tool tells the model when `attachmentSourceOf` found a device reference but no bytes behind it. */
export const attachmentBytesNotHere = (objectId: string): string =>
  `Object ${objectId} kept its bytes on another device, or they are no longer on this one, so there is nothing here to read. Ask the person to open the board on the device the file was dropped on, or for the file again.`;

/**
 * What a server-side read is sent for the object's file, or `null` when it kept no reference or its
 * device-held bytes are gone (evicted, or held on another device). Throws when bytes that ARE here
 * cannot be read.
 */
export async function attachmentSourceOf(data: Record<string, unknown>, readBytes: AttachmentBytesReader): Promise<AttachmentSource | null> {
  const sourceFileKey = field(data, 'sourceFileKey');
  if (sourceFileKey) return { sourceFileKey };
  const legacyDataUrl = field(data, 'sourceDataUrl');
  if (legacyDataUrl) return { dataUrl: legacyDataUrl };
  const sourceMediaUrl = field(data, 'sourceMediaUrl');
  if (!sourceMediaUrl) return null;
  const blob = await readBytes(sourceMediaUrl);
  return blob ? { dataUrl: await blobToDataUrl(blob) } : null;
}
