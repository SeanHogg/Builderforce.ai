import { describe, it, expect } from 'vitest';
import { orderDdlStatements } from '../../../scripts/lib/orderDdlStatements.mjs';

const fk = 'ALTER TABLE "cron_jobs" ADD CONSTRAINT "cron_jobs_fk" FOREIGN KEY ("a") REFERENCES "public"."t"("b") ON DELETE cascade';

describe('orderDdlStatements', () => {
  it('keeps statements without a foreign key in their original order', () => {
    const input = ['CREATE TYPE "x" AS ENUM(\'a\')', 'CREATE TABLE "t" ("b" integer)', 'CREATE INDEX "i" ON "t" ("b")'];
    expect(orderDdlStatements(input)).toEqual(input);
  });

  it('regression: a foreign key goes after the unique index its referenced column depends on', () => {
    const table = 'CREATE TABLE "t" ("b" serial NOT NULL)';
    const unique = 'CREATE UNIQUE INDEX "uq_t_b" ON "t" USING btree ("b")';
    expect(orderDdlStatements([table, fk, unique])).toEqual([table, unique, fk]);
  });

  it('keeps foreign keys in their relative order and tolerates leading whitespace', () => {
    const fk2 = '\n  ALTER TABLE "u" ADD CONSTRAINT "u_fk" FOREIGN KEY ("c") REFERENCES "t"("b")';
    expect(orderDdlStatements([fk, 'CREATE INDEX "i" ON "t" ("b")', fk2])).toEqual(['CREATE INDEX "i" ON "t" ("b")', fk, fk2]);
  });

  it('does not treat other ALTER TABLE statements as foreign keys', () => {
    const check = 'ALTER TABLE "t" ADD CONSTRAINT "c" CHECK ("b" > 0)';
    expect(orderDdlStatements([check, fk])).toEqual([check, fk]);
  });
});
