/** regression: the tenant model list is a bounded read (LIST_ROW_CAP), newest first, like every unpaged list. */
import { drizzle } from 'drizzle-orm/pg-proxy';
import { expect, it } from 'vitest';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { LIST_ROW_CAP } from '../../domain/shared/boundedInt';
import { listTenantModels } from './tenantModelService';

it('regression: lists at most LIST_ROW_CAP models in one query', async () => {
  const sent: Array<{ text: string; params: unknown[] }> = [];
  const db = drizzle(async (text, params) => {
    sent.push({ text, params });
    return { rows: [] };
  }) as unknown as Db;
  expect(await listTenantModels({} as Env, db, 7)).toEqual([]);
  expect(sent).toHaveLength(1);
  expect(sent[0]!.text).toMatch(/order by "tenant_models"."updated_at" desc limit \$2$/);
  expect(sent[0]!.params).toEqual([7, LIST_ROW_CAP]);
});
