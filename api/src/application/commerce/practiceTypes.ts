import { StatusError } from '../../domain/shared/errors';

/** `agency_clients.status`. */
export const CLIENT_STATUSES = ['active', 'paused', 'ended', 'prospect'] as const;
export type ClientStatus = (typeof CLIENT_STATUSES)[number];

/** `consultant_consultations.status`. */
export const CONSULTATION_STATUSES = ['scheduled', 'delivered', 'cancelled', 'no_show'] as const;
export type ConsultationStatus = (typeof CONSULTATION_STATUSES)[number];

/** `card_decks.visibility`. */
export const DECK_VISIBILITY = ['private', 'unlisted', 'public'] as const;
export type DeckVisibility = (typeof DECK_VISIBILITY)[number];

export const isClientStatus = (v: unknown): v is ClientStatus =>
  typeof v === 'string' && (CLIENT_STATUSES as readonly string[]).includes(v);
export const isConsultationStatus = (v: unknown): v is ConsultationStatus =>
  typeof v === 'string' && (CONSULTATION_STATUSES as readonly string[]).includes(v);
export const isDeckVisibility = (v: unknown): v is DeckVisibility =>
  typeof v === 'string' && (DECK_VISIBILITY as readonly string[]).includes(v);

export class PracticeError extends StatusError<400 | 404 | 409> {
  constructor(message: string, status: 400 | 404 | 409 = 400) {
    super(message, status);
    this.name = 'PracticeError';
  }
}

export const requireRef = (v: string, what: string): string => {
  const s = v.trim();
  if (!s || s.length > 64) throw new PracticeError(`${what} is required and must be 64 characters or fewer`);
  return s;
};
