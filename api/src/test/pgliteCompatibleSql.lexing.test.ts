/** The shared PGlite rewrite's lexer: escape strings, nested block comments and dollar-quoted bodies, as Postgres reads them. */
import { describe, expect, it } from 'vitest';
import { pgliteCompatibleSql } from './pgliteCompatibleSql';

describe('pgliteCompatibleSql — escape strings', () => {
  it("regression: a backslash escapes the next character inside E'…', so the string ends at its real closing quote", () => {
    const sql = "SELECT E'it\\'s (a vector, b vector)';\nCREATE TABLE m (e vector);";
    expect(pgliteCompatibleSql(sql)).toBe("SELECT E'it\\'s (a vector, b vector)';\nCREATE TABLE m (e text);");
  });

  it("regression: a lowercase e'…' string keeps doubled quotes and escaped backslashes inside it", () => {
    const sql = "SELECT e'a''b \\\\ (c vector)';\nCREATE TABLE m (e vector);";
    expect(pgliteCompatibleSql(sql)).toBe("SELECT e'a''b \\\\ (c vector)';\nCREATE TABLE m (e text);");
  });

  it('regression: a backslash in a plain string escapes nothing', () => {
    expect(pgliteCompatibleSql("INSERT INTO p VALUES ('C:\\');\nCREATE TABLE m (e vector);"))
      .toBe("INSERT INTO p VALUES ('C:\\');\nCREATE TABLE m (e text);");
  });
});

describe('pgliteCompatibleSql — nested block comments', () => {
  it('regression: a block comment ends at the closer of its own opener, not the first closer', () => {
    const sql = '/* outer /* inner */ (x vector) */\nCREATE TABLE m (e vector);';
    expect(pgliteCompatibleSql(sql)).toBe('/* outer /* inner */ (x vector) */\nCREATE TABLE m (e text);');
  });
});

describe('pgliteCompatibleSql — dollar-quoted bodies', () => {
  it('regression: an apostrophe inside $$…$$ never pairs with a quote after the body', () => {
    const sql = "COMMENT ON TABLE m IS $$it's$$;\nCREATE TABLE n (e vector);\nSELECT 'done';";
    expect(pgliteCompatibleSql(sql)).toBe("COMMENT ON TABLE m IS $$it's$$;\nCREATE TABLE n (e text);\nSELECT 'done';");
  });

  it('regression: a tagged body ends only at its own tag, and a body nested in it is lexed on its own', () => {
    const sql = "CREATE FUNCTION f() RETURNS text AS $fn$ SELECT 'it''s' || $q$don't$q$ $fn$ LANGUAGE sql;\nCREATE TABLE n (e vector);";
    expect(pgliteCompatibleSql(sql))
      .toBe("CREATE FUNCTION f() RETURNS text AS $fn$ SELECT 'it''s' || $q$don't$q$ $fn$ LANGUAGE sql;\nCREATE TABLE n (e text);");
  });

  it('regression: DDL inside a DO block is still rewritten, and a string inside it is still kept', () => {
    expect(pgliteCompatibleSql("DO $$ BEGIN ALTER TABLE m ADD COLUMN e vector; PERFORM 'a vector'::text; END $$;"))
      .toBe("DO $$ BEGIN ALTER TABLE m ADD COLUMN e text; PERFORM 'a vector'::text; END $$;");
  });

  it('regression: a $ inside an identifier or a positional parameter does not open a body', () => {
    const sql = 'CREATE TABLE a$b$ (x$ int, e vector);\nSELECT $1, $2;';
    expect(pgliteCompatibleSql(sql)).toBe('CREATE TABLE a$b$ (x$ int, e text);\nSELECT $1, $2;');
  });
});
