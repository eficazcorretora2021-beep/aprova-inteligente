/**
 * Auditoria de segurança e desempenho do banco, direto no catálogo do Postgres local.
 * Falha se uma tabela nova vier sem RLS, se uma função privilegiada ficar exposta
 * ou se uma chave estrangeira ficar sem índice.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { anonimo } from "./ajuda";

const db = new Client({ connectionString: process.env.SUPABASE_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres" });
const consulta = async (sql: string) => (await db.query(sql)).rows;

beforeAll(async () => {
  await db.connect();
});
afterAll(async () => {
  await db.end();
});

describe("auditoria do banco", () => {
  it("todas as tabelas públicas têm RLS ligado e forçado", async () => {
    const r = await consulta(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and (not c.relrowsecurity or not c.relforcerowsecurity)`);
    expect(r).toEqual([]);
  });

  it("tabelas sem política são só as de uso exclusivo do servidor", async () => {
    const r = await consulta(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'
      and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) order by 1`);
    expect(r.map((x) => x.relname)).toEqual(["cache_ia", "pesquisas_youtube"]);
  });

  it("visitante sem login não tem permissão em nenhuma tabela", async () => {
    const r = await consulta(`select table_name from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public'`);
    expect(r).toEqual([]);
    const { error } = await anonimo().from("concursos").select("id").limit(1);
    expect(error).not.toBeNull();
  });

  it("funções privilegiadas têm search_path fixo e não são executáveis por visitante", async () => {
    const r = await consulta(`select p.proname, p.proconfig, has_function_privilege('anon', p.oid, 'execute') anon
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosecdef`);
    expect(r.length).toBeGreaterThan(0);
    for (const f of r) {
      expect(f.proconfig ?? [], f.proname).toContain('search_path=""');
      expect(f.anon, f.proname).toBe(false);
    }
    const semPath = await consulta(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and (p.proconfig is null or not exists (select 1 from unnest(p.proconfig) x where x like 'search_path=%'))`);
    expect(semPath).toEqual([]);
  });

  it("toda chave estrangeira tem índice na coluna inicial", async () => {
    const r = await consulta(`select c.conrelid::regclass::text tabela, c.conname from pg_constraint c join pg_namespace n on n.oid = c.connamespace
      where c.contype = 'f' and n.nspname = 'public'
      and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])`);
    expect(r).toEqual([]);
  });

  it("buckets de arquivos são privados", async () => {
    const r = await consulta(`select id, public from storage.buckets order by id`);
    expect(r.length).toBeGreaterThan(0);
    for (const b of r) expect(b.public, b.id).toBe(false);
  });

  it("nenhum padrão de data usa o dia em UTC (sempre o fuso de Brasília)", async () => {
    const r = await consulta(`select table_name, column_name, column_default from information_schema.columns
      where table_schema = 'public' and data_type = 'date' and column_default is not null`);
    for (const c of r) expect(c.column_default, `${c.table_name}.${c.column_name}`).toContain("America/Sao_Paulo");
  });
});
