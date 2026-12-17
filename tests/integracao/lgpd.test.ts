import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { admin, criarUsuario, removerUsuario, type Usuario } from "./ajuda";
import { apagarArquivosDoUsuario, BUCKETS_PESSOAIS, listarArquivos } from "@/lib/arquivos-servidor";
import { TABELAS_PESSOAIS } from "@/lib/exportar-tabelas";

let a: Usuario;
let b: Usuario;
const TIPO: Record<string, string> = { editais: "application/pdf", provas: "application/pdf", audios: "audio/wav" };

beforeAll(async () => {
  [a, b] = await Promise.all([criarUsuario("Ana"), criarUsuario("Bruno")]);
  for (const u of [a, b]) {
    for (const bucket of BUCKETS_PESSOAIS) {
      // Arquivos em subpastas, como o sistema guarda (usuario/concurso/arquivo)
      for (const caminho of [`${u.id}/c1/a`, `${u.id}/c1/sub/b`, `${u.id}/c2/c`]) {
        const { error } = await admin.storage.from(bucket).upload(caminho, new Blob([new Uint8Array([1, 2, 3, 4])], { type: TIPO[bucket] }), { upsert: true, contentType: TIPO[bucket] });
        expect(error).toBeNull();
      }
    }
  }
});

afterAll(async () => {
  await apagarArquivosDoUsuario(admin, b.id);
  await Promise.all([removerUsuario(a.id), removerUsuario(b.id)]);
});

describe("LGPD: arquivos e exportação", () => {
  it("lista arquivos em subpastas", async () => {
    expect((await listarArquivos(admin, "editais", a.id)).sort()).toEqual([`${a.id}/c1/a`, `${a.id}/c1/sub/b`, `${a.id}/c2/c`]);
  });

  it("exclusão apaga todos os arquivos da pessoa nos 3 buckets e não toca nos de outra", async () => {
    expect(await apagarArquivosDoUsuario(admin, a.id)).toBe(9);
    for (const bucket of BUCKETS_PESSOAIS) {
      expect(await listarArquivos(admin, bucket, a.id)).toEqual([]);
      expect(await listarArquivos(admin, bucket, b.id)).toHaveLength(3);
    }
  });

  it("a exportação cobre toda tabela com dados de usuário", async () => {
    const pg = new Client({ connectionString: "postgresql://postgres:postgres@127.0.0.1:54322/postgres" });
    await pg.connect();
    const { rows } = await pg.query<{ tabela: string }>(`
      select distinct c.table_name as tabela from information_schema.columns c
      join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
      where c.table_schema = 'public' and c.column_name in ('user_id', 'owner_user_id')`);
    await pg.end();
    const exportadas = new Set(TABELAS_PESSOAIS.map(([t]) => t));
    expect(rows.map((r) => r.tabela).filter((t) => !exportadas.has(t))).toEqual([]);
  });

  it("a leitura da exportação (sessão da pessoa) nunca traz dados de outra", async () => {
    await b.cliente.from("concursos").insert({ nome: "Do Bruno", cargo: "X", horas_por_dia: 2, dias_semana: [1] });
    for (const [tabela, dono] of TABELAS_PESSOAIS) {
      const { data, error } = await a.cliente.from(tabela).select(dono).limit(1000);
      expect(error, tabela).toBeNull();
      for (const linha of (data ?? []) as unknown as Record<string, string | null>[]) {
        // Questões do catálogo compartilhado (dono nulo) são públicas para leitura; nunca de outra pessoa
        expect([a.id, null], tabela).toContain(linha[dono]);
      }
    }
  });

  it("conta com questões próprias já respondidas pode ser excluída (nada fica para trás)", async () => {
    const c = await criarUsuario("Carla");
    const { data: conc } = await c.cliente.from("concursos").insert({ nome: "X", cargo: "Y", horas_por_dia: 2, dias_semana: [1] }).select("id").single();
    const { data: d } = await c.cliente.from("disciplinas").insert({ concurso_id: conc!.id, nome: "Matemática", chave: "matematica" }).select("id").single();
    const { data: a } = await c.cliente.from("assuntos").insert({ disciplina_id: d!.id, nome: "Porcentagem", chave: "porcentagem" }).select("id").single();
    const { data: q, error } = await c.cliente.from("questoes").insert({
      owner_user_id: c.id, origem: "adaptada", disciplina_chave: "matematica", assunto_chave: "porcentagem", tipo: "certo_errado",
      enunciado: "Afirmação própria", gabarito: "C", gabarito_status: "definitivo", content_hash: crypto.randomUUID(),
    }).select("id").single();
    expect(error).toBeNull();
    expect((await c.cliente.from("respostas").insert({ questao_id: q!.id, assunto_id: a!.id, resposta: "C", correta: true })).error).toBeNull();
    const { error: e } = await admin.auth.admin.deleteUser(c.id);
    expect(e).toBeNull();
    expect((await admin.from("questoes").select("id").eq("id", q!.id)).data).toEqual([]);
    expect((await admin.from("respostas").select("id").eq("user_id", c.id)).data).toEqual([]);
  });
});
