/** Evidence belongs to the host that observed the change. Never infer a shipment from a successful edit. */
export interface CloseOutEvidence {
  shipped: boolean;
  verified: boolean;
  openPlaceholders: number;
  hasTicket: boolean;
}

/** Enough evidence to suppress an empty continuation. Ticket closure also requires the host review gate. */
export function finishConditionMet(input: CloseOutEvidence): boolean {
  return input.shipped && input.verified && input.openPlaceholders === 0 && input.hasTicket;
}

/** A missing independent review holds the ticket without reawakening the model for bookkeeping. */
export function closeOutDecision(input: CloseOutEvidence, reviewPending: () => boolean) {
  const finishing = finishConditionMet(input);
  const reviewHeld = finishing && reviewPending();
  return { finishing, reviewHeld, mayClose: finishing && !reviewHeld };
}
