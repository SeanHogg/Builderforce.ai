/** Project chat and publish intents resolved into the owning workspace. */
import { canvasAppPath } from './canvasHost';

export interface CanvasChatLink {
  chatId: number | null;
  ticket: { kind: string; ref: string } | null;
}

/** The work-item kinds a chat can be linked to from a link. */
const TICKET_KINDS = new Set(['portfolio', 'objective', 'initiative', 'roadmap', 'spec', 'epic', 'gap', 'task']);

/** `<kind>:<ref>` → a ticket, or null when it is not one a chat can link to. */
export function parseTicketParam(raw: string | null | undefined): { kind: string; ref: string } | null {
  if (!raw) return null;
  const separator = raw.indexOf(':');
  if (separator <= 0) return null;
  const kind = raw.slice(0, separator);
  const ref = raw.slice(separator + 1);
  return ref && TICKET_KINDS.has(kind) ? { kind, ref } : null;
}

/** The chat a link names, from its `chat` and `ticket` parameters. */
export function canvasChatLinkFrom(params: { get: (name: string) => string | null }): CanvasChatLink {
  const chat = Number(params.get('chat'));
  return {
    chatId: Number.isInteger(chat) && chat > 0 ? chat : null,
    ticket: parseTicketParam(params.get('ticket')),
  };
}

/** True when the link names a project chat — the case that opens on its canvas board. */
export function namesProjectChat(link: CanvasChatLink): boolean {
  return link.chatId !== null || link.ticket !== null;
}

/** The canvas page for a project, opening the chat the link names. */
export function canvasChatHref(projectId: number, link: CanvasChatLink): string {
  const query = new URLSearchParams();
  if (link.chatId !== null) query.set('chat', String(link.chatId));
  if (link.ticket) query.set('ticket', `${link.ticket.kind}:${link.ticket.ref}`);
  return canvasAppPath(projectId, query.toString());
}

/** `?panel=publish` opens the workspace's Publish panel; `?prescription=<id>` names the Insights fix being built. */
export const PUBLISH_PANEL_PARAM = 'panel';
export const PUBLISH_PANEL_VALUE = 'publish';
export const PRESCRIPTION_PARAM = 'prescription';

const PRESCRIPTION_ID = /^[A-Za-z0-9_-]{1,64}$/;

export interface CanvasPublishLink {
  /** The link asks for the Publish panel to be open on arrival. */
  openPublish: boolean;
  /** The Insights fix this workspace was opened for, or null. */
  prescriptionId: string | null;
}

/** The Publish-panel request and the fix a link names — the one reading of these parameters. */
export function canvasPublishLinkFrom(params: { get: (name: string) => string | null }): CanvasPublishLink {
  const prescription = params.get(PRESCRIPTION_PARAM);
  return {
    openPublish: params.get(PUBLISH_PANEL_PARAM) === PUBLISH_PANEL_VALUE,
    prescriptionId: prescription && PRESCRIPTION_ID.test(prescription) ? prescription : null,
  };
}

/** The canvas page for a project with its Publish panel open, building the preview of an Insights fix. */
export function canvasFixPreviewHref(projectId: number, prescriptionId: string): string {
  const query = new URLSearchParams({ [PUBLISH_PANEL_PARAM]: PUBLISH_PANEL_VALUE, [PRESCRIPTION_PARAM]: prescriptionId });
  return canvasAppPath(projectId, query.toString());
}
