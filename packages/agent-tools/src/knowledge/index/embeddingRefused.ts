/**
 * A model file that cannot give vectors: the engine refuses to embed with it ({@link EMBEDDING_REFUSED}), or the file store
 * refuses to open it as the declared model ({@link MODEL_FILE_REFUSED}, `bfi-host/pinnedFile.ts`). It is about the FILE, not
 * the text, so no other text and no later try can succeed: the host has no embedder until the file changes, an index serves
 * exact + lexical, and its stored vectors stay as they are.
 */

/** The code the engine's message starts with, up to the first colon. */
export const EMBEDDING_REFUSED = 'embedding_refused';
/** The code of a file that is not the one the model's catalog row pins. */
export const MODEL_FILE_REFUSED = 'model_file_refused';

/** Whether `e` says that the model file was refused. */
export function isFileRefusal(e: unknown): e is Error {
    return e instanceof Error && [EMBEDDING_REFUSED, MODEL_FILE_REFUSED].some((code) => e.message.startsWith(`${code}:`));
}

/** `e` as the host's log tells it: a refusal also says what it means for the search. */
export function toldRefusal(e: unknown): unknown {
    return isFileRefusal(e) ? new Error(`${e.message}; knowledge search serves exact + lexical only until the model file changes`, { cause: e }) : e;
}
