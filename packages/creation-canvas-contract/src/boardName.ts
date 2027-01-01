/**
 * THE NAME OF A SESSION NOBODY NAMED: what stands for "no name" between a device and the API, and how both read it.
 *
 * A device keeps no name at all for such a session, and shows its own translated default. What it SENDS still has a title in it,
 * because an API that is already out refuses a board without one for good (`canvas_board_title_invalid`). So this text goes on the
 * wire, and only there; the column of the API has it as its default, and lists of that API carry it.
 */
export const UNNAMED_SESSION = 'Untitled session';

/**
 * Every default a client that is out has stored or sent as if it were a name: the one on the wire, the one a board of notes was
 * stored with, and the translated ones "New canvas" sent to the API (`creationCanvas.untitledSession`, as it read then).
 * A default that is only shown does not belong here.
 */
const DEFAULT_NAMES: ReadonlySet<string> = new Set([
  UNNAMED_SESSION,
  'Untitled board',
  'Unbenannte Sitzung',
  'Sesión sin título',
  'Session sans titre',
  '未命名会话',
]);

/** The name somebody gave a session, trimmed; undefined when there is none, or only a default. */
export function givenBoardName(title: unknown): string | undefined {
  const name = typeof title === 'string' ? title.trim() : '';
  return name && !DEFAULT_NAMES.has(name) ? name : undefined;
}

/** A name as a change of a board carries it. `titleWas`: the one it takes the place of, null for none; absent from an older client. */
export interface BoardRename { title?: unknown; titleWas?: unknown }

/**
 * Whether a rename would replace a name its writer never saw: the board has one now that is neither the new name nor the one it says it
 * takes the place of. The version a write is made over does not tell, for it can match by accident. A write with no `titleWas` cannot say.
 */
export function replacesUnseenName(current: unknown, { title, titleWas }: BoardRename): boolean {
  const [now, name] = [givenBoardName(current), givenBoardName(title)];
  return now !== undefined && name !== undefined && titleWas !== undefined && now !== name && now !== givenBoardName(titleWas);
}
