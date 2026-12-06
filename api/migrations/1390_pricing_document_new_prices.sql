-- 1390 · the published pricing document keeps PRICES ONLY, at the new prices.
-- The document used to carry English `features` / `excluded` lists next to the prices; plan
-- rows now come from the plan limits through `GET /api/pricing`, so those lists are dropped
-- from the stored document (readers stay tolerant of an old row that still has them).
-- Pro 15 / 144, Teams 12 / 120 per seat with a 3-seat minimum, Managed AgentHost 39. A row that
-- was never saved falls back to DEFAULT_PRICING_DOCUMENT, which carries the same numbers.
-- Applied to the draft and the published copy so a later publish cannot restore the old prices.
-- Expand only: one JSON document is rewritten in place; no column or table is altered or dropped.

UPDATE platform_pricing_configuration
SET draft_document = jsonb_set(
      draft_document, '{plans}',
      COALESCE((
        SELECT jsonb_agg(
                 CASE p->>'id'
                   WHEN 'pro'   THEN (p - 'features' - 'excluded') || '{"monthly":15,"yearly":144}'::jsonb
                   WHEN 'teams' THEN (p - 'features' - 'excluded') || '{"monthly":12,"yearly":120,"minimumSeats":3}'::jsonb
                   ELSE p - 'features' - 'excluded'
                 END ORDER BY ord)
        FROM jsonb_array_elements(draft_document->'plans') WITH ORDINALITY AS t(p, ord)
      ), '[]'::jsonb)
    ) || '{"managedAgentHostMonthly":39}'::jsonb,
    published_document = jsonb_set(
      published_document, '{plans}',
      COALESCE((
        SELECT jsonb_agg(
                 CASE p->>'id'
                   WHEN 'pro'   THEN (p - 'features' - 'excluded') || '{"monthly":15,"yearly":144}'::jsonb
                   WHEN 'teams' THEN (p - 'features' - 'excluded') || '{"monthly":12,"yearly":120,"minimumSeats":3}'::jsonb
                   ELSE p - 'features' - 'excluded'
                 END ORDER BY ord)
        FROM jsonb_array_elements(published_document->'plans') WITH ORDINALITY AS t(p, ord)
      ), '[]'::jsonb)
    ) || '{"managedAgentHostMonthly":39}'::jsonb,
    updated_at = now()
WHERE key = 'public';
