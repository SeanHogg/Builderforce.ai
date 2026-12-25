/**
 * The module shape of every image vendor that answers in ONE HTTP call: the vendor declares
 * the request and how to read the reply, and the key, model and per-call timeout plumbing is
 * written here once. (FluxAPI is not one of these: it polls an async task.)
 */
import { tierLookup } from '../catalogIndex';
import { executeImageGeneration, type ImageGenParams, type ImageGenResult, type ImageModelTier, type ImageVendorModule } from './types';

type ImageCall = Parameters<typeof executeImageGeneration>[0];

interface SingleCallImageVendorSpec extends Pick<ImageVendorModule, 'id' | 'catalog' | 'apiKeyFrom'> {
  /** Tier of a model id the catalog does not list. */
  defaultTier: ImageModelTier;
  /** The endpoint, body and anything that differs from a plain Bearer JSON POST. */
  request(params: ImageGenParams): Pick<ImageCall, 'endpoint' | 'body'> & Partial<ImageCall>;
  parse(model: string, raw: unknown, responseFormat: ImageGenParams['responseFormat']): ImageGenResult;
}

export function singleCallImageVendor({ defaultTier, request, parse, ...module }: SingleCallImageVendorSpec): ImageVendorModule {
  return {
    ...module,
    tierFor: tierLookup(module.catalog, defaultTier),
    async generate(params) {
      return executeImageGeneration({
        vendorId: module.id,
        apiKey: params.apiKey,
        model: params.model,
        timeoutMs: params.timeoutMs,
        parseResponse: (raw) => parse(params.model, raw, params.responseFormat),
        ...request(params),
      });
    },
  };
}
