/**
 * Running a practice — agency branding, client retainers, consultations and the
 * knowledge a consultant sells (PRD 19 §9).
 *
 * This module is the public path; the code lives in one module per responsibility:
 * `practiceTypes` (statuses, PracticeError), `practiceAgency` (brand and clients),
 * `practiceConsultations` (consultations and {@link clientEconomics}) and
 * `practiceKnowledge` (knowledge documents and decks).
 *
 * ── WHY THESE FOUR TABLES ARE ONE MODULE ────────────────────────────────────
 * They describe one business: an agency has a brand it puts in front of clients,
 * clients it holds on retainer, consultations it delivers to them, and knowledge
 * documents it sells or shares. BurnRateOS split them across `agency` and
 * `consultant`, and the split is why neither could answer the question a practice
 * actually asks — "is this client profitable" — which needs the retainer from one
 * side and the delivered hours from the other. {@link clientEconomics} is that
 * question.
 *
 * ── RETAINER VS DELIVERED IS THE WHOLE POINT ────────────────────────────────
 * `agency_clients.retainer_cents` is what is billed; `consultant_consultations`
 * carries `duration_min` and `rate_cents`, which is what was delivered. A
 * practice that only tracks one of them discovers its worst client at renewal.
 * The comparison is deliberately reported as BOTH numbers plus a ratio rather
 * than as a single "margin", because the two are measured differently — one is
 * contractual and one is observed — and collapsing them hides which is which.
 *
 * ── BRANDING IS PER AGENCY, NOT PER TENANT ──────────────────────────────────
 * `agency_ref` exists because one workspace can run more than one practice — a
 * holding company, or a studio with two labels. So the key on every read here is
 * (tenant, agency_ref), and a tenant-only read would silently blend two brands.
 *
 * ── A CONSULTATION IS NOT A BOOKING ─────────────────────────────────────────
 * `consultant_consultations.reservation_id` points at a `booking_reservations`
 * row when the session was scheduled through the booking product, and is null
 * when it was not — a call that happened on somebody's own calendar is still
 * billable. Making the pointer required would have forced every practice onto the
 * scheduling product to record work it had already done.
 */

export {
  CLIENT_STATUSES,
  CONSULTATION_STATUSES,
  DECK_VISIBILITY,
  PracticeError,
  isClientStatus,
  isConsultationStatus,
  isDeckVisibility,
  type ClientStatus,
  type ConsultationStatus,
  type DeckVisibility,
} from './practiceTypes';
export { addClient, branding, listClients, listPractices, setBranding, setClientStatus } from './practiceAgency';
export { clientEconomics, consultationsFor, recordConsultation, setConsultationStatus } from './practiceConsultations';
export { knowledgeDocsFor, listDecks, publishKnowledgeDoc, saveDeck } from './practiceKnowledge';
