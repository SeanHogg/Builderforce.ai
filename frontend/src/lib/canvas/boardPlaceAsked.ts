/**
 * A place pressed in the whole World (Insights, the file cabinet): it opens in a session, so the session's board is gone to and opens it
 * there as soon as it stands.
 */
import { createSessionAsk } from './sessionAsk';

const place = createSessionAsk<string>();

/** `placeId`: as the board's World names its places. */
export const askForBoardPlace = (sessionId: string, placeId: string): void => place.ask(sessionId, placeId);
export const forgetBoardPlace = (): void => place.forget();
export const useBoardPlaceAsked = place.useAsked;
