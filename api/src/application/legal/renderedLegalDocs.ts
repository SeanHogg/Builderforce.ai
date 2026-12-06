/**
 * The legal documents AS READERS SEE THEM: the active document with its plan tokens rendered from
 * the pricing contract. The public endpoints (`/api/auth/legal/*`) read through here; the admin
 * and MCP editors keep reading the raw document from `legalDocsService`, because an amend must
 * round-trip the tokens, never the numbers they stood for.
 */
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { getPricingContract } from '../pricing/pricingContract';
import { getActiveLegalDoc, type LegalDocResponse, type LegalDocType } from './legalDocsService';
import { renderPlanTokens } from './planTokens';

/** A document with its tokens rendered. The contract is read only when the text uses a token. */
export async function renderLegalDoc(db: Db, env: Env | undefined, doc: LegalDocResponse): Promise<LegalDocResponse> {
  if (!doc.content.includes('{{plan.')) return doc;
  return { ...doc, content: renderPlanTokens(doc.content, await getPricingContract(db, env)) };
}

export async function getRenderedLegalDoc(db: Db, env: Env | undefined, documentType: LegalDocType): Promise<LegalDocResponse> {
  return renderLegalDoc(db, env, await getActiveLegalDoc(db, documentType));
}
