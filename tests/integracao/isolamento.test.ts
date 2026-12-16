import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, anonimo, concursoExemplo, criarUsuario, entrar, removerUsuario, type Usuario } from "./ajuda";

let a: Usuario;
let b: Usuario;
let concursoA: string;
let disciplinaA: string;
let assuntoA: string;

beforeAll(async () => {
  [a, b] = await Promise.all([criarUsuario("Ana"), criarUsuario("Bruno")]);
  const c = await a.cliente.from("concursos").insert(concursoExemplo({ nome: "Concurso da Ana" })).select().single();
  if (c.error) throw c.error;
  concursoA = c.data.id;
  const d = await a.cliente.from("disciplinas").insert({ concurso_id: concursoA, nome: "Português", chave: "portugues" }).select().single();
  if (d.error) throw d.error;
  disciplinaA = d.data.id;
  const s = await a.cliente.from("assuntos").insert({ disciplina_id: disciplinaA, nome: "Crase", chave: "crase" }).select().single();
  if (s.error) throw s.error;
  assuntoA = s.data.id;
});

afterAll(async () => {
  await Promise.all([removerUsuario(a.id), removerUsuario(b.id)]);
});

describe("persistência", () => {
  it("cria perfil automaticamente com o nome do cadastro", async () => {
    const { data } = await a.cliente.from("perfis").select("nome").single();
    expect(data?.nome).toBe("Ana");
  });

  it("dados continuam salvos após sair e entrar de novo (nova sessão)", async () => {
    await a.cliente.auth.signOut();
    a.cliente = await entrar(a.email, a.senha);
    const { data, error } = await a.cliente.from("concursos").select("id, nome, user_id");
    expect(error).toBeNull();
    expect(data).toEqual([{ id: concursoA, nome: "Concurso da Ana", user_id: a.id }]);
  });

  it("preenche user_id automaticamente com o usuário logado", async () => {
    const { data } = await a.cliente.from("disciplinas").select("user_id").eq("id", disciplinaA).single();
    expect(data?.user_id).toBe(a.id);
  });
});

describe("isolamento entre usuários", () => {
  it("B não vê concursos, disciplinas, assuntos nem perfil de A", async () => {
    for (const tabela of ["concursos", "disciplinas", "assuntos"]) {
      const { data, error } = await b.cliente.from(tabela).select("id");
      expect(error).toBeNull();
      expect(data).toEqual([]);
    }
    const { data: perfil } = await b.cliente.from("perfis").select("id").eq("id", a.id);
    expect(perfil).toEqual([]);
  });

  it("B não consegue buscar o concurso de A pelo id", async () => {
    const { data } = await b.cliente.from("concursos").select("*").eq("id", concursoA).maybeSingle();
    expect(data).toBeNull();
  });

  it("B não altera nem apaga dados de A", async () => {
    const upd = await b.cliente.from("concursos").update({ nome: "invadido" }).eq("id", concursoA).select();
    expect(upd.data).toEqual([]);
    const del = await b.cliente.from("concursos").delete().eq("id", concursoA).select();
    expect(del.data).toEqual([]);
    const { data } = await admin.from("concursos").select("nome").eq("id", concursoA).single();
    expect(data?.nome).toBe("Concurso da Ana");
  });

  it("B não cria registro em nome de A", async () => {
    const { error } = await b.cliente.from("concursos").insert(concursoExemplo({ user_id: a.id }));
    expect(error?.code).toBe("42501"); // bloqueado pela política de segurança
  });

  it("B não transfere um registro próprio para A", async () => {
    const meu = await b.cliente.from("concursos").insert(concursoExemplo()).select().single();
    const { error } = await b.cliente.from("concursos").update({ user_id: a.id }).eq("id", meu.data!.id);
    expect(error).not.toBeNull();
  });

  it("B não pendura dados em registros de A, mesmo sabendo o id", async () => {
    const d = await b.cliente.from("disciplinas").insert({ concurso_id: concursoA, nome: "Intrusa", chave: "intrusa" });
    expect(d.error?.code).toBe("23503"); // chave estrangeira (id, user_id) recusa
    const s = await b.cliente.from("assuntos").insert({ disciplina_id: disciplinaA, nome: "Intruso", chave: "intruso" });
    expect(s.error?.code).toBe("23503");
    const p = await b.cliente.from("planos").insert({ concurso_id: concursoA, versao: 99 });
    expect(p.error?.code).toBe("23503");
  });

  it("B não lê nem usa questões privadas de A", async () => {
    const q = await a.cliente
      .from("questoes")
      .insert({
        owner_user_id: a.id,
        origem: "inedita_ia",
        modelo_ia: "simulado-1", // Etapa 6: inédita de IA sempre identifica o modelo
        disciplina_chave: "portugues",
        assunto_chave: "crase",
        tipo: "certo_errado",
        enunciado: "Questão privada da Ana",
        gabarito: "C",
        content_hash: "hash-ana-1",
      })
      .select()
      .single();
    expect(q.error).toBeNull();
    const vista = await b.cliente.from("questoes").select("id").eq("id", q.data!.id);
    expect(vista.data).toEqual([]);
    const resp = await b.cliente.from("respostas").insert({ questao_id: q.data!.id, resposta: "C", correta: true });
    expect(resp.error).not.toBeNull();
  });

  it("usuário comum não cria questão marcada como oficial", async () => {
    const { error } = await b.cliente.from("questoes").insert({
      owner_user_id: b.id,
      origem: "oficial",
      disciplina_chave: "x",
      assunto_chave: "y",
      tipo: "certo_errado",
      enunciado: "Falsa oficial",
      content_hash: "h-oficial",
    });
    expect(error).not.toBeNull();
  });

  it("usuário não grava consumo de IA nem lê o cache de IA (só o servidor)", async () => {
    const ins = await b.cliente.from("uso_ia").insert({ user_id: b.id, operacao: "x", provedor: "y" });
    expect(ins.error?.code).toBe("42501");
    await admin.from("cache_ia").insert({ chave: "teste-cache", operacao: "x", resultado: {} });
    const cache = await b.cliente.from("cache_ia").select("*");
    expect(cache.data ?? []).toEqual([]);
    await admin.from("cache_ia").delete().eq("chave", "teste-cache");
  });

  it("usuário não grava em catálogos compartilhados", async () => {
    const { error } = await b.cliente.from("bancas").insert({ nome: "Banca X", sigla: "BX" });
    expect(error).not.toBeNull();
  });

  it("visitante sem login não lê nada", async () => {
    const anon = anonimo();
    for (const tabela of ["concursos", "perfis", "questoes", "bancas", "respostas"]) {
      const { data } = await anon.from(tabela).select("*");
      expect(data ?? []).toEqual([]);
    }
  });
});

describe("dois usuários usando ao mesmo tempo", () => {
  it("gravações simultâneas ficam separadas por usuário", async () => {
    const lote = (prefixo: string) => Array.from({ length: 15 }, (_, i) => concursoExemplo({ nome: `${prefixo} ${i}` }));
    const [ra, rb] = await Promise.all([
      Promise.all(lote("A").map((c) => a.cliente.from("concursos").insert(c))),
      Promise.all(lote("B").map((c) => b.cliente.from("concursos").insert(c))),
    ]);
    expect([...ra, ...rb].every((r) => r.error === null)).toBe(true);

    const [la, lb] = await Promise.all([
      a.cliente.from("concursos").select("nome, user_id"),
      b.cliente.from("concursos").select("nome, user_id"),
    ]);
    expect(la.data!.every((c) => c.user_id === a.id)).toBe(true);
    expect(lb.data!.every((c) => c.user_id === b.id)).toBe(true);
    expect(la.data!.filter((c) => c.nome.startsWith("A ")).length).toBe(15);
    expect(lb.data!.filter((c) => c.nome.startsWith("B ")).length).toBe(15);
    expect(la.data!.some((c) => c.nome.startsWith("B "))).toBe(false);
  });
});

describe("regras de integridade", () => {
  it("planejamento é histórico: não reescreve parâmetros nem exclui", async () => {
    const p = await a.cliente.from("planos").insert({ concurso_id: concursoA, versao: 1, parametros: { horas: 3 } }).select().single();
    expect(p.error).toBeNull();
    const alt = await a.cliente.from("planos").update({ parametros: { horas: 5 } }).eq("id", p.data!.id);
    expect(alt.error?.message).toMatch(/históricos/);
    const del = await a.cliente.from("planos").delete().eq("id", p.data!.id).select();
    expect(del.data).toEqual([]);
    // Nova versão desativando a anterior é permitido
    await a.cliente.from("planos").update({ ativo: false }).eq("id", p.data!.id);
    const v2 = await a.cliente
      .from("planos")
      .insert({ concurso_id: concursoA, versao: 2, plano_anterior_id: p.data!.id, motivo: "data da prova alterada" });
    expect(v2.error).toBeNull();
  });

  it("só um plano ativo por concurso", async () => {
    const r = await a.cliente.from("planos").insert({ concurso_id: concursoA, versao: 3 });
    expect(r.error).not.toBeNull();
  });

  it("atividade de estudo exige exatamente 10 questões; revisão leve não tem bateria", async () => {
    const { data: plano } = await a.cliente.from("planos").select("id").eq("ativo", true).single();
    const base = { plano_id: plano!.id, data: "2027-01-10", assunto_id: assuntoA };
    expect((await a.cliente.from("atividades").insert({ ...base, tipo: "estudo", qtd_questoes: 9 })).error).not.toBeNull();
    expect((await a.cliente.from("atividades").insert({ ...base, tipo: "estudo", qtd_questoes: 10 })).error).toBeNull();
    expect((await a.cliente.from("atividades").insert({ ...base, tipo: "revisao_leve", qtd_questoes: 10 })).error).not.toBeNull();
    expect((await a.cliente.from("atividades").insert({ ...base, tipo: "revisao_leve", qtd_questoes: 0 })).error).toBeNull();
  });

  it("valida entradas no banco (horas, dias da semana, link, data da prova)", async () => {
    const casos = [
      concursoExemplo({ horas_por_dia: 0 }),
      concursoExemplo({ horas_por_dia: 20 }),
      concursoExemplo({ dias_semana: [7] }),
      concursoExemplo({ link_edital: "javascript:alert(1)" }),
      concursoExemplo({ data_inicio: "2027-02-01", data_prova: "2027-01-01" }),
    ];
    for (const c of casos) {
      expect((await a.cliente.from("concursos").insert(c)).error).not.toBeNull();
    }
  });

  it("aceita concurso sem data de prova definida (planejamento provisório)", async () => {
    const { error } = await a.cliente.from("concursos").insert(concursoExemplo({ data_prova: null }));
    expect(error).toBeNull();
  });
});

describe("exclusão de conta", () => {
  it("apaga em cascata todos os dados do usuário", async () => {
    const c = await criarUsuario("Temporário");
    const conc = await c.cliente.from("concursos").insert(concursoExemplo()).select().single();
    await c.cliente.from("disciplinas").insert({ concurso_id: conc.data!.id, nome: "Matemática", chave: "matematica" });
    await removerUsuario(c.id);
    for (const tabela of ["concursos", "disciplinas"]) {
      const { count } = await admin.from(tabela).select("id", { count: "exact", head: true }).eq("user_id", c.id);
      expect(count).toBe(0);
    }
    const { count } = await admin.from("perfis").select("id", { count: "exact", head: true }).eq("id", c.id);
    expect(count).toBe(0);
  });
});
