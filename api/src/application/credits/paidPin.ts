/**
 * THE "is this a paid pin" rule — does a request pin an operator-funded paid model? One
 * owner for every gate that asks it: the gateway's credit gate (`creditGate.gateCredits`,
 * which refuses such a pin at zero credits) and the strict-pin decision
 * (`decideStrictPin`, which does not honour it when the credit policy routes Auto).
 *
 * Paid = a premium selection, or a routable id whose catalog tier is not FREE — unless the
 * tenant's own connected account serves it (then the tenant pays, not the operator).
 *
 * The id is asked about as the gateway DISPATCHES it (`canonicalModelId`: superseded → live
 * successor). A pin of a retired paid model is served its paid
 * successor, so it is a paid pin too — judged on the raw id it was unroutable, and a zero-credit
 * workspace was served a paid model.
 */
import { isRoutableModel, tierForModel } from '../llm/vendors';
import { canonicalModelId } from '../llm/modelPoolComposition';

export function pinsPaidModel(pinnedModel: string, facts: { premiumSelected: boolean; pinnedByoModel: boolean }): boolean {
  if (facts.pinnedByoModel) return false;
  if (facts.premiumSelected) return true;
  const dispatched = canonicalModelId(pinnedModel);
  return dispatched !== '' && isRoutableModel(dispatched) && tierForModel(dispatched) !== 'FREE';
}
