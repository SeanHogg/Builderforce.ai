/** The shared PGlite rewrite's edge cases: the bare type only in type positions, casts, schema prefixes, and the extension. */
import { describe, expect, it } from 'vitest';
import { pgliteCompatibleSql } from './pgliteCompatibleSql';

describe('pgliteCompatibleSql — type positions only', () => {
  it('regression: an unquoted column named vector is not rewritten, only its type is', () => {
    const sql = 'CREATE TABLE m (id int, vector text, b vector);\nALTER TABLE m ADD COLUMN vector text;\nALTER TABLE m DROP COLUMN vector;\nCREATE INDEX m_v ON m (vector);\nSELECT vector FROM m;';
    expect(pgliteCompatibleSql(sql)).toBe('CREATE TABLE m (id int, vector text, b text);\nALTER TABLE m ADD COLUMN vector text;\nALTER TABLE m DROP COLUMN vector;\nCREATE INDEX m_v ON m (vector);\nSELECT vector FROM m;');
  });

  it('regression: a column named vector of type vector keeps its name', () => {
    expect(pgliteCompatibleSql('CREATE TABLE m (vector vector);\nALTER TABLE m ADD COLUMN IF NOT EXISTS vector vector NOT NULL;'))
      .toBe('CREATE TABLE m (vector text);\nALTER TABLE m ADD COLUMN IF NOT EXISTS vector text NOT NULL;');
  });

  it('regression: string literals are never rewritten', () => {
    const sql = "COMMENT ON COLUMN m.e IS 'a vector, b vector(3), CREATE EXTENSION vector;';\nINSERT INTO m (note) VALUES ('(a vector)');";
    expect(pgliteCompatibleSql(sql)).toBe(sql);
  });

  it('regression: comments are never rewritten, and a comment between name and type does not hide the type', () => {
    const sql = '-- (a vector, b vector(3))\n/* CREATE EXTENSION vector; e vector */\nCREATE TABLE m (a int, -- the embedding\n  e vector);';
    expect(pgliteCompatibleSql(sql)).toBe('-- (a vector, b vector(3))\n/* CREATE EXTENSION vector; e vector */\nCREATE TABLE m (a int, -- the embedding\n  e text);');
  });

  it('regression: ALTER COLUMN … TYPE vector and SET DATA TYPE halfvec become text', () => {
    expect(pgliteCompatibleSql('ALTER TABLE m ALTER COLUMN e TYPE vector;\nALTER TABLE m ALTER COLUMN f SET DATA TYPE halfvec USING f::halfvec;'))
      .toBe('ALTER TABLE m ALTER COLUMN e TYPE text;\nALTER TABLE m ALTER COLUMN f SET DATA TYPE text USING f::text;');
  });

  it('regression: a select alias named vector is not a type position', () => {
    const sql = 'SELECT e vector FROM m;';
    expect(pgliteCompatibleSql(sql)).toBe(sql);
  });
});

describe('pgliteCompatibleSql — casts', () => {
  it('regression: ::vector, ::vector[] and NULL::vector become text casts', () => {
    expect(pgliteCompatibleSql("SELECT '[1,2,3]'::vector, x::vector[], NULL::vector AS e, y :: public.halfvec FROM m;"))
      .toBe("SELECT '[1,2,3]'::text, x::text[], NULL::text AS e, y :: text FROM m;");
  });

  it('regression: a sized cast becomes text', () => {
    expect(pgliteCompatibleSql('SELECT NULL::vector(1024);')).toBe('SELECT NULL::text;');
  });
});

describe('pgliteCompatibleSql — more type positions', () => {
  it('regression: CAST(x AS vector) becomes a text cast, with array brackets and a bracketed operand', () => {
    expect(pgliteCompatibleSql('SELECT CAST(x AS vector), CAST(y AS public.halfvec[]), CAST((a) AS vector) FROM m;'))
      .toBe('SELECT CAST(x AS text), CAST(y AS text[]), CAST((a) AS text) FROM m;');
  });

  it('regression: an alias AS vector outside a CAST is kept', () => {
    const sql = 'SELECT * FROM (SELECT e AS vector) s;';
    expect(pgliteCompatibleSql(sql)).toBe(sql);
  });

  it('regression: RETURNS vector and RETURNS SETOF vector become text', () => {
    expect(pgliteCompatibleSql("CREATE FUNCTION g() RETURNS vector LANGUAGE sql AS 'SELECT NULL';\nCREATE FUNCTION h() RETURNS SETOF public.vector LANGUAGE sql AS 'SELECT NULL';"))
      .toBe("CREATE FUNCTION g() RETURNS text LANGUAGE sql AS 'SELECT NULL';\nCREATE FUNCTION h() RETURNS SETOF text LANGUAGE sql AS 'SELECT NULL';");
  });

  it('regression: a domain over vector, with or without AS, becomes a domain over text', () => {
    expect(pgliteCompatibleSql('CREATE DOMAIN emb AS vector NOT NULL;\nCREATE DOMAIN s.emb2 halfvec;'))
      .toBe('CREATE DOMAIN emb AS text NOT NULL;\nCREATE DOMAIN s.emb2 text;');
  });

  it('regression: a function argument after the first, with an argument mode, becomes text', () => {
    expect(pgliteCompatibleSql('CREATE PROCEDURE p(a int, IN e vector, INOUT f halfvec[]) LANGUAGE sql AS $$ SELECT 1 $$;'))
      .toBe('CREATE PROCEDURE p(a int, IN e text, INOUT f text[]) LANGUAGE sql AS $$ SELECT 1 $$;');
  });

  it('regression: a function body is rewritten too, CAST and all', () => {
    expect(pgliteCompatibleSql('CREATE FUNCTION f(a int, e vector) RETURNS SETOF vector AS $$ SELECT CAST(NULL AS vector) $$ LANGUAGE sql;'))
      .toBe('CREATE FUNCTION f(a int, e text) RETURNS SETOF text AS $$ SELECT CAST(NULL AS text) $$ LANGUAGE sql;');
  });
});

describe('pgliteCompatibleSql — unnamed routine arguments', () => {
  it('regression: an unnamed argument of CREATE FUNCTION becomes text, first or later, with a mode or array brackets', () => {
    expect(pgliteCompatibleSql('CREATE FUNCTION f(text, vector) RETURNS int AS $$ SELECT 1 $$ LANGUAGE sql;\nCREATE OR REPLACE FUNCTION public.g(vector, halfvec[], VARIADIC vector[]) RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;'))
      .toBe('CREATE FUNCTION f(text, text) RETURNS int AS $$ SELECT 1 $$ LANGUAGE sql;\nCREATE OR REPLACE FUNCTION public.g(text, text[], VARIADIC text[]) RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;');
  });

  it('regression: DROP FUNCTION and COMMENT ON FUNCTION signatures name the rewritten type', () => {
    expect(pgliteCompatibleSql('DROP FUNCTION f(vector);\nDROP FUNCTION IF EXISTS s.f(text, halfvec);\nCOMMENT ON FUNCTION f(vector) IS $$x$$;'))
      .toBe('DROP FUNCTION f(text);\nDROP FUNCTION IF EXISTS s.f(text, text);\nCOMMENT ON FUNCTION f(text) IS $$x$$;');
  });

  it('regression: a column list or a call argument named vector is not a routine signature', () => {
    const sql = 'CREATE INDEX m_v ON m (vector);\nINSERT INTO m (id, vector) VALUES (1, NULL);\nSELECT f(a, vector) FROM m;';
    expect(pgliteCompatibleSql(sql)).toBe(sql);
  });
});

describe('pgliteCompatibleSql — plpgsql DECLARE sections', () => {
  it('regression: variables declared on one line after DECLARE and after ; become text', () => {
    expect(pgliteCompatibleSql('DO $$ DECLARE v vector; w halfvec; BEGIN NULL; END $$;'))
      .toBe('DO $$ DECLARE v text; w text; BEGIN NULL; END $$;');
  });

  it('regression: a multi-line DECLARE section rewrites each vector variable, with CONSTANT, arrays, defaults and NOT NULL', () => {
    expect(pgliteCompatibleSql('CREATE FUNCTION g() RETURNS void LANGUAGE plpgsql AS $f$\nDECLARE\n  n int := 0;\n  v vector;\n  c CONSTANT halfvec[] := NULL;\n  d public.vector NOT NULL DEFAULT NULL;\nBEGIN v := NULL; END $f$;'))
      .toBe('CREATE FUNCTION g() RETURNS void LANGUAGE plpgsql AS $f$\nDECLARE\n  n int := 0;\n  v text;\n  c CONSTANT text[] := NULL;\n  d text NOT NULL DEFAULT NULL;\nBEGIN v := NULL; END $f$;');
  });

  it('regression: statements after BEGIN and a cursor DECLARE keep a table or column named vector', () => {
    const sql = 'DO $$ DECLARE n int; BEGIN SELECT vector INTO n FROM m; ANALYZE vector; END $$;\nDECLARE c CURSOR FOR SELECT vector FROM m;';
    expect(pgliteCompatibleSql(sql)).toBe(sql);
  });
});

describe('pgliteCompatibleSql — select-list aliases', () => {
  it('regression: an unquoted alias after a comma in a top-level select list is kept', () => {
    const sql = 'SELECT a, e vector, b FROM m;\nSELECT a, e halfvec\nFROM m;';
    expect(pgliteCompatibleSql(sql)).toBe(sql);
  });

  it('regression: an alias after a comma in a subquery or CTE select list is kept', () => {
    const sql = 'SELECT * FROM (SELECT a, e vector, b FROM m) s;\nWITH q AS (\n  SELECT a, e vector\n  FROM m\n) SELECT * FROM q;';
    expect(pgliteCompatibleSql(sql)).toBe(sql);
  });
});

describe('pgliteCompatibleSql — schema prefixes', () => {
  it('regression: the fully quoted bare type "public"."vector" becomes text', () => {
    expect(pgliteCompatibleSql('CREATE TABLE m ("e" "public"."vector", "f" "public"."halfvec"[] NOT NULL);'))
      .toBe('CREATE TABLE m ("e" text, "f" text[] NOT NULL);');
  });

  it('regression: any schema prefix is taken with the type, sized or bare', () => {
    expect(pgliteCompatibleSql('CREATE TABLE m (a extensions.vector(3), b "extensions"."vector"(3), c extensions.vector, d x::extensions.vector);'))
      .toBe('CREATE TABLE m (a text, b text, c text, d x::text);');
  });
});

describe('pgliteCompatibleSql — CREATE EXTENSION', () => {
  it('regression: only the vector extension is dropped, never vectorscale or another extension', () => {
    const sql = 'CREATE EXTENSION IF NOT EXISTS vectorscale;\nCREATE EXTENSION "vectorscale" CASCADE;\nCREATE EXTENSION pg_trgm;';
    expect(pgliteCompatibleSql(sql)).toBe(sql);
  });

  it('regression: the vector extension is dropped with its own options', () => {
    expect(pgliteCompatibleSql('CREATE EXTENSION IF NOT EXISTS "vector" WITH SCHEMA extensions VERSION \'0.8.0\' CASCADE;\nSELECT 1;'))
      .toBe('\nSELECT 1;');
  });

  it('regression: an unterminated CREATE EXTENSION vector does not swallow the statement after it', () => {
    expect(pgliteCompatibleSql('CREATE EXTENSION vector\nCREATE TABLE a (x int);')).toBe('\nCREATE TABLE a (x int);');
  });
});
