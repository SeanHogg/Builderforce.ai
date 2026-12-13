/**
 * The route-file `handle` wrapper: run a handler, answer a named domain error as
 * `{ error: message }` at the error's own status, and let everything else reach
 * `app.onError`. One definition, so the four route files that each carried a copy
 * cannot drift on the body shape.
 *
 * `fixedStatus` lists further error classes that answer at a FIXED status (their
 * own carries no `status`), e.g. a missing stored file -> 404.
 */

type StatusError = Error & { status: number };
type ErrorClass<E extends Error> = abstract new (...args: never[]) => E;

export const domainErrorHandler = (
  ErrorType: ErrorClass<StatusError>,
  ...fixedStatus: Array<readonly [ErrorClass<Error>, number]>
) =>
  async (run: () => Promise<Response>): Promise<Response> => {
    try {
      return await run();
    } catch (error) {
      if (error instanceof ErrorType) return Response.json({ error: error.message }, { status: error.status });
      for (const [Type, status] of fixedStatus) {
        if (error instanceof Type) return Response.json({ error: error.message }, { status });
      }
      throw error;
    }
  };
