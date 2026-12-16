import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, concursoExemplo, criarUsuario, removerUsuario, type Usuario } from "./ajuda";
import { gerarPlano, somarDias } from "@/lib/planejamento/gerar";
import { hojeBrasil } from "@/lib/datas";

let a: Usuario;
let b: Usuario;
let concursoA: string;
let assunto: string;
const hoje = hojeBrasil();
const prova = somarDias(hoje, 20);

const atividade = (extra: Record<string, unknown>) => ({
  data: hoje, ordem: 0, tipo: "estudo", assuntoId: assunto, objetivo: "x", tempoMin: 45, qtdQuestoes: 10, fase: "intensiva", proximaRevisao: null, ...extra,
});
const criar = (u: Usuario, concurso: string, atividades: unknown[], motivo: string | null = null) =>
  u.cliente.rpc("criar_plano", { p_concurso: concurso, p_parametros: { teste: true }, p_avisos: [], p_motivo: motivo, p_atividades: atividades });

beforeAll(async () => {
  [a, b] = await Promise.all([criarUsuario("Ana"), criarUsuario("Bruno")]);
  concursoA = (await a.cliente.from("concursos").insert(concursoExemplo({ data_prova: prova, data_inicio: hoje })).select().single()).data!.id;
  const d = (await a.cliente.from("disciplinas").insert({ concurso_id: concursoA, nome: "Português", chave: "portugues" }).select().single()).data!;
  assunto = (await a.cliente.from("assuntos").insert({ disciplina_id: d.id, nome: "Crase", chave: "crase" }).select().single()).data!.id;
});
afterAll(async () => {
  await Promise.all([removerUsuario(a.id), removerUsuario(b.id)]);
});

describe("plano salvo no banco", () => {
  it("grava um plano gerado pelo algoritmo, com todas as atividades", async () => {
    const plano = gerarPlano({
      hoje, dataInicio: hoje, dataProva: prova, horasPorDia: 2, diasSemana: [0, 1, 2, 3, 4, 5, 6],
      assuntos: [{ id: assunto, nome: "Crase", disciplinaId: "d", disciplinaNome: "Português", prioridade: 1, dominio: 0.2 }],
    });
    const r = await criar(a, concursoA, plano.atividades);
    expect(r.error).toBeNull();
    const { data } = await a.cliente.from("atividades").select("id").eq("plano_id", r.data);
    expect(data).toHaveLength(plano.atividades.length);
  });

  it("recalcular cria nova versão e preserva a anterior (histórico)", async () => {
    const r = await criar(a, concursoA, [atividade({})], "mudei a data");
    expect(r.error).toBeNull();
    const { data: planos } = await a.cliente.from("planos").select("versao, ativo, motivo").eq("concurso_id", concursoA).order("versao");
    expect(planos!.map((p) => [p.versao, p.ativo])).toEqual([[1, false], [2, true]]);
    expect(planos![1].motivo).toBe("mudei a data");
    const { count } = await a.cliente.from("atividades").select("id", { count: "exact", head: true }).eq("status", "pendente");
    expect(count).toBeGreaterThan(1); // atividades da versão 1 continuam salvas
  });

  it("usuário não apaga planos nem reescreve os parâmetros", async () => {
    await a.cliente.from("planos").delete().eq("concurso_id", concursoA);
    const { count } = await a.cliente.from("planos").select("id", { count: "exact", head: true }).eq("concurso_id", concursoA);
    expect(count).toBe(2);
    const up = await a.cliente.from("planos").update({ parametros: { outro: 1 } }).eq("concurso_id", concursoA);
    expect(up.error).not.toBeNull();
  });
});

describe("regras do plano regressivo no banco (última barreira)", () => {
  it.each([
    ["bateria na véspera", { data: somarDias(prova, -1) }],
    ["bateria 2 dias antes", { data: somarDias(prova, -2) }],
    ["revisão comum 2 dias antes", { data: somarDias(prova, -2), tipo: "revisao", qtdQuestoes: 0, assuntoId: assunto }],
    ["qualquer coisa no dia da prova", { data: prova, tipo: "revisao_leve", qtdQuestoes: 0, assuntoId: null }],
    ["revisão agendada para depois da prova", { proximaRevisao: somarDias(prova, 1) }],
    ["bateria com menos de 10 questões", { qtdQuestoes: 5 }],
    ["revisão leve com questões", { data: somarDias(prova, -1), tipo: "revisao_leve", qtdQuestoes: 10, assuntoId: null }],
  ])("recusa %s (e não muda o plano ativo)", async (_, extra) => {
    const r = await criar(a, concursoA, [atividade(extra)]);
    expect(r.error).not.toBeNull();
    const { data } = await a.cliente.from("planos").select("versao").eq("concurso_id", concursoA).eq("ativo", true).single();
    expect(data!.versao).toBe(2); // transação desfeita por inteiro
  });

  it("aceita revisão leve nos dois últimos dias", async () => {
    const r = await criar(a, concursoA, [
      atividade({}),
      atividade({ data: somarDias(prova, -2), tipo: "revisao_leve", qtdQuestoes: 0, assuntoId: null, fase: "revisao_leve" }),
      atividade({ data: somarDias(prova, -1), tipo: "revisao_leve", qtdQuestoes: 0, assuntoId: null, fase: "vespera" }),
    ]);
    expect(r.error).toBeNull();
  });
});

describe("isolamento do plano e do diagnóstico", () => {
  it("outra pessoa não cria plano no concurso de outra", async () => {
    const r = await criar(b, concursoA, []);
    expect(r.error?.message).toContain("Concurso não encontrado");
  });
  it("outra pessoa não vê planos, atividades nem diagnósticos", async () => {
    await a.cliente.from("diagnosticos").insert({ concurso_id: concursoA, autoavaliacao: { x: "basico" } });
    for (const t of ["planos", "atividades", "diagnosticos"] as const) {
      const { data } = await b.cliente.from(t).select("id");
      expect(data, t).toEqual([]);
    }
  });
  it("outra pessoa não marca atividade de outra como concluída", async () => {
    const { data: ativ } = await a.cliente.from("atividades").select("id").limit(1).single();
    await b.cliente.from("atividades").update({ status: "concluida" }).eq("id", ativ!.id);
    const { data } = await admin.from("atividades").select("status").eq("id", ativ!.id).single();
    expect(data!.status).toBe("pendente");
  });
});
