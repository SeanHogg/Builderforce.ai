/** The pages under `/create` that are not a session's own. */
const CANVAS_PAGES: readonly string[] = ["new", "build", "local", "join", "invitations"];

/** The session an in-app route opens, also as the web's page for a session with no network names it (`/create/local?board=`). */
export function sessionOfPath(path: string): string | undefined {
  const named = /^\/create\/([\w-]{1,128})(?=$|[/?#])/.exec(path)?.[1];
  if (named && !CANVAS_PAGES.includes(named)) return named;
  return /^\/create\/local\?(?:[^#]*&)?board=([\w-]{1,128})(?=$|[&#])/.exec(path)?.[1];
}
