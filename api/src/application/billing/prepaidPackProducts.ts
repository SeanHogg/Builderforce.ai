/**
 * EVERY PREPAID-PACK PRODUCT, as a list — the one place a new wallet's "buy a pack"
 * is registered. `purchaseRegistry` turns each entry into a `ONE_OFF_SETTLERS` row;
 * a route picks its product by importing the entry directly. Adding a product is an
 * entry file (`prepaidPackProduct.ts` describes the shape) and a line here.
 */
import { commsPackProduct } from '../phone/commsPacks';
import { spawnPackProduct } from '../spawn/spawnPacks';
import { creditPackProduct } from '../credits/creditPackProduct';
import { replayPackProduct } from '../commerce/replayPackProduct';
import { apiTopUpProduct } from './apiWallet/apiTopUpProduct';
import type { PrepaidPackProduct } from './prepaidPackProduct';

export const PREPAID_PACK_PRODUCTS: readonly PrepaidPackProduct[] = [
  commsPackProduct,
  spawnPackProduct,
  replayPackProduct,
  creditPackProduct,
  apiTopUpProduct,
];
