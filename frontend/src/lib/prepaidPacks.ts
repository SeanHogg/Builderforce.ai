/**
 * The wire shapes of the ONE prepaid-pack flow (`api/.../billing/prepaidPacks.ts`):
 * comms credit, Spawn tokens and recording packs are all bought and settled the same way,
 * so every client reads the same two shapes.
 */

/** One pack on sale: charged `amountCents` USD, credits `units` of the wallet's own unit. */
export interface PrepaidPackDto {
  id: string;
  amountCents: number;
  units: number;
}

/** What settling a returned checkout answers. `applied` is false when it had already been credited. */
export interface PrepaidPackCompletion {
  applied: boolean;
  /** Units the pack granted, in the wallet's own unit (cents, tokens, recordings). */
  credited: number;
  /** The wallet's balance after, same unit. */
  balance: number;
}
