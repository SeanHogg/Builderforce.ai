/**
 * `@seanhogg/builderforce-insights` — the root exports shared TYPES only.
 *
 * Nothing here is a value, so importing the root can never pull in rrweb or any
 * module's runtime. Use a subpath for behaviour:
 *
 *   `/errors`    browser error capture        `/replay`    session replay
 *   `/server`    server-side error capture    `/feedback`  feedback widget
 */

export type { PageError, PageErrorHandler } from './shared/pageErrors';
export type { BatchSink, PostOptions, PostResult } from './shared/transport';
