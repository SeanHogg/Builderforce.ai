/** Payload columns — the ones that carry meaning. Every table has the rest. */
export const BOILERPLATE = new Set([
  'id', 'created_at', 'updated_at', 'deleted_at', 'created_by', 'updated_by',
  'tenant_id', 'account_id', 'segment_id', 'company_id', 'archived_at',
  'is_active', 'is_archived',
]);
