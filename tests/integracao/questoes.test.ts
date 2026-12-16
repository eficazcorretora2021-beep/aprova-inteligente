import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { admin, concursoExemplo, criarUsuario, removerUsuario, type Usuario } from "./ajuda";
import { hojeBrasil } from "@/lib/datas";
import { somarDias } from "@/lib/planejamento/gerar";

let a: Usuario;
let b: Usuario;
let assuntoA: string;
let assuntoB: string;
let atividadeA: string;
let atividadeB: string;
const catalogo: string[] = [];
let propriaA: string;
const hoje = hojeBrasil();

const questaoIA = (n: number, extra: Record<string, unknown> = {}) => ({
  owner_user_id: null, origem: "inedita_ia", disciplina_chave: "portugues", assunto_chave: "crase-teste-e6", tipo: "certo_errado",
  enunciado: `Afirmação de teste ${n} ${randomUUID()}`, gabarito: "C", gabarito_status: "definitivo", modelo_ia: "simulado-1", prompt_versao: "t",
  content_hash: randomUUID(), ...extra,
});

async function preparar(u: Usuario) {
  const c = (await u.cliente.from("concursos").insert(concursoExemplo({ data_prova: somarDias(hoje, 30), data_inicio: hoje })).select().single()).data!;
  const d = (await u.cliente.from("disciplinas").insert({ concurso_id: c.id, nome: "Português", chave: "portugues" }).select().single()).data!;
  const assunto = (await u.cliente.from("assuntos").insert({ disciplina_id: d.id, nome: "Crase", chave: "crase-teste-e6" }).select().single()).data!.id;
  const plano = await u.cliente.rpc("criar_plano", {
    p_concurso: c.id, p_parametros: {}, p_avisos: [], p_motivo: null,
    p_atividades: [{ data: hoje, ordem: 0, tipo: "estudo", assuntoId: assunto, objetivo: "x", tempoMin: 45, qtdQuestoes: 10, fase: "intensiva", proximaRevisao: null }],
  });
  expect(plano.error).toBeNull();
  const atividade = (await u.cliente.from("atividades").select("id").eq("plano_id", plano.data).single()).data!.id;
  return { assunto, atividade };
}

beforeAll(async () => {
  [a, b] = await Promise.all([criarUsuario("Ana"), criarUsuario("Bruno")]);
  ({ assunto: assuntoA, atividade: atividadeA } = await preparar(a));
  ({ assunto: assuntoB, atividade: atividadeB } = await preparar(b));
  const { data, error } = await admin.from("questoes").insert(Array.from({ length: 12 }, (_, i) => questaoIA(i))).select("id");
  expect(error).toBeNull();
  catalogo.push(...data!.map((q) => q.id));
  propriaA = (await a.cliente.from("questoes").insert({
    owner_user_id: a.id, origem: "adaptada", disciplina_chave: "portugues", assunto_chave: "crase-teste-e6", tipo: "certo_errado",
    enunciado: "Questão própria da Ana", gabarito: "E", content_hash: randomUUID(),
  }).select("id").single()).data!.id;
});
afterAll(async () => {
  await Promise.all([removerUsuario(a.id), removerUsuario(b.id)]);
  await admin.from("questoes").delete().in("id", catalogo);
});

describe("catálogo de questões inéditas de IA", () => {
  it("questão inédita de IA precisa identificar o modelo", async () => {
    const r = await admin.from("questoes").insert(questaoIA(99, { modelo_ia: null }));
    expect(r.error?.message).toMatch(/questoes_ia_identificada/);
  });
  it("usuário não grava no catálogo compartilhado nem cria questão oficial", async () => {
    const r1 = await a.cliente.from("questoes").insert(questaoIA(100));
    expect(r1.error).not.toBeNull();
    const r2 = await a.cliente.from("questoes").insert({ ...questaoIA(101), owner_user_id: a.id, origem: "oficial" });
    expect(r2.error).not.toBeNull();
  });
  it("todos leem o catálogo; ninguém lê questão própria de outro", async () => {
    const { data } = await b.cliente.from("questoes").select("id").in("id", [...catalogo, propriaA]);
    expect(data).toHaveLength(catalogo.length);
  });
});

describe("baterias isoladas por usuário", () => {
  it("bateria aceita até 10 questões, sem repetir", async () => {
    const linhas = catalogo.slice(0, 10).map((q, i) => ({ atividade_id: atividadeA, questao_id: q, ordem: i + 1 }));
    expect((await a.cliente.from("bateria_questoes").insert(linhas)).error).toBeNull();
    expect((await a.cliente.from("bateria_questoes").insert({ atividade_id: atividadeA, questao_id: catalogo[10], ordem: 11 })).error).not.toBeNull();
    expect((await a.cliente.from("bateria_questoes").insert({ atividade_id: atividadeA, questao_id: catalogo[0], ordem: 5 })).error).not.toBeNull();
  });
  it("outro usuário não vê nem altera a bateria", async () => {
    const { data } = await b.cliente.from("bateria_questoes").select("id").eq("atividade_id", atividadeA);
    expect(data).toEqual([]);
    const r = await b.cliente.from("bateria_questoes").insert({ atividade_id: atividadeA, questao_id: catalogo[11], ordem: 1 });
    expect(r.error).not.toBeNull();
    await b.cliente.from("bateria_questoes").delete().eq("atividade_id", atividadeA);
    const { count } = await admin.from("bateria_questoes").select("id", { count: "exact", head: true }).eq("atividade_id", atividadeA);
    expect(count).toBe(10);
  });
  it("não é possível usar a questão privada de outra pessoa", async () => {
    const r = await b.cliente.from("bateria_questoes").insert({ atividade_id: atividadeB, questao_id: propriaA, ordem: 1 });
    expect(r.error).not.toBeNull();
  });
  it("tipo de erro fica na resposta da própria pessoa", async () => {
    const { data: r } = await a.cliente
      .from("respostas")
      .insert({ questao_id: catalogo[0], assunto_id: assuntoA, atividade_id: atividadeA, resposta: "E", correta: false })
      .select("id")
      .single();
    expect((await a.cliente.from("respostas").update({ tipo_erro: "conceito" }).eq("id", r!.id)).error).toBeNull();
    const { data: deB } = await b.cliente.from("respostas").select("id").eq("id", r!.id);
    expect(deB).toEqual([]);
  });
});

describe("reportes, materiais e recuperação", () => {
  it("reporte é individual e único por questão", async () => {
    expect((await a.cliente.from("questao_reportes").insert({ questao_id: catalogo[1], motivo: "gabarito errado" })).error).toBeNull();
    expect((await a.cliente.from("questao_reportes").insert({ questao_id: catalogo[1] })).error).not.toBeNull();
    const { data } = await b.cliente.from("questao_reportes").select("id");
    expect(data).toEqual([]);
  });
  it("material do professor é privado", async () => {
    const m = { titulo: "t", explicacao: "e", exemplos: [], resumo: ["r"], erros_comuns: [], dicas_prova: [] };
    expect((await a.cliente.from("materiais").insert({ assunto_id: assuntoA, atividade_id: atividadeA, tipo: "explicacao", conteudo: m })).error).toBeNull();
    expect((await b.cliente.from("materiais").select("id")).data).toEqual([]);
    expect((await b.cliente.from("materiais").insert({ assunto_id: assuntoA, tipo: "explicacao", conteudo: m })).error).not.toBeNull();
    expect((await a.cliente.from("materiais").insert({ assunto_id: assuntoA, tipo: "outro", conteudo: m })).error).not.toBeNull();
  });
  it("recuperação aponta só para atividade da própria pessoa", async () => {
    const planoA = (await a.cliente.from("atividades").select("plano_id").eq("id", atividadeA).single()).data!.plano_id;
    const base = { data: hoje, ordem: 99, tipo: "recuperacao", tempo_sugerido_min: 45, qtd_questoes: 10 };
    const ok = await a.cliente.from("atividades").insert({ ...base, plano_id: planoA, assunto_id: assuntoA, origem_atividade_id: atividadeA }).select("id").single();
    expect(ok.error).toBeNull();
    const planoB = (await b.cliente.from("atividades").select("plano_id").eq("id", atividadeB).single()).data!.plano_id;
    const ruim = await b.cliente.from("atividades").insert({ ...base, plano_id: planoB, assunto_id: assuntoB, origem_atividade_id: atividadeA });
    expect(ruim.error).not.toBeNull();
  });
});
