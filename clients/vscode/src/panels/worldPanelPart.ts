/**
 * A part of the World panel that answers its own messages (the list sections, the project model, procedures). The panel makes
 * its parts when it opens and disposes them when it closes, so a part holds nothing while the World is shut.
 */
export interface WorldPanelLink {
  post(msg: unknown): void;
  respond(id: string | undefined, ok: boolean, result?: unknown, error?: string): void;
}

export type WorldPanelMessage = { type: string; id?: string } & Record<string, unknown>;

export interface WorldPanelPart {
  /** True when the message was this part's. */
  handle(msg: WorldPanelMessage): Promise<boolean>;
  /** The panel was shown or hidden: a part stops its live work while nobody can see it. */
  setVisible?(visible: boolean): void;
  dispose?(): void;
}

export type WorldPanelParts = (link: WorldPanelLink) => WorldPanelPart[];

/** Procedures: the page's messages (`{ call }`) and the host's frames (`{ frame }`), each in one envelope. */
export const SKILLS_CALL = "skills.call" as const;
export const SKILLS_FRAME = "skills.frame" as const;
