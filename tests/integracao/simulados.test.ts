import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { admin, concursoExemplo, criarUsuario, removerUsuario, type Usuario } from "./ajuda";
import { hojeBrasil } from "@/lib/datas";
import { somarDias } from "@/lib/planejamento/gerar";

let a: Usuario;
let b: Usuario;
const hoje = hojeBrasil();
const chave = `simulado-teste-${randomUUID().slice(0, 6)}`;
const questoes: string[] = [];
type Prep = { concurso: string; assunto: string; plano: string };
let pa: Prep;
let pb: Prep;

async function preparar(u: Usuario): Promise<Prep> {
  const c = (await u.cliente.from("concursos").insert(concursoExemplo({ data_prova: somarDias(hoje, 30), data_inicio: hoje })).select().single()).data!;
  const d = (await u.cliente.from("disciplinas").insert({ concurso_id: c.id, nome: "Português", chave: "portugues" }).select().single()).data!;
  const assunto = (await u.cliente.from("assuntos").insert({ disciplina_id: d.id, nome: "Crase", chave }).select().single()).data!.id;
  const p = await u.cliente.rpc("criar_plano", { p_concurso: c.id, p_parametros: {}, p_avisos: [], p_motivo: null, p_atividades: [] });
  return { concurso: c.id, assunto, plano: p.data as string };
}

async function novoSimulado(u: Usuario, p: Prep) {
  const s = (await u.cliente.from("simulados").insert({ concurso_id: p.concurso, tipo: "assunto" }).select("id").single()).data!.id;
  const r = await u.cliente.from("simulado_questoes").insert(questoes.map((q, i) => ({ simulado_id: s, questao_id: q, assunto_id: p.assunto, ordem: i + 1 })));
  expect(r.error).toBeNull();
  return s;
}

beforeAll(async () => {
  [a, b] = await Promise.all([criarUsuario("Ana"), criarUsuario("Bruno")]);
  [pa, pb] = await Promise.all([preparar(a), preparar(b)]);
  const { data } = await admin
    .from("questoes")
    .insert([1, 2, 3].map((n) => ({
      owner_user_id: null, origem: "inedita_ia", disciplina_chave: "portugues", assunto_chave: chave, tipo: "certo_errado",
      enunciado: `Afirmação ${n} ${randomUUID()}`, gabarito: "C", gabarito_status: "definitivo", modelo_ia: "simulado-1", prompt_versao: "t", content_hash: randomUUID(),
    })))
    .select("id");
  questoes.push(...data!.map((q) => q.id));
});
afterAll(async () => {
  await Promise.all([removerUsuario(a.id), removerUsuario(b.id)]);
  await admin.from("questoes").delete().in("id", questoes);
});

describe("simulados", () => {
  it("são privados: outra pessoa não vê, não responde e não usa o concurso alheio", async () => {
    const s = await novoSimulado(a, pa);
    expect((await b.cliente.from("simulados").select("id").eq("id", s)).data).toEqual([]);
    expect((await b.cliente.from("simulado_questoes").select("id").eq("simulado_id", s)).data).toEqual([]);
    expect((await b.cliente.from("respostas").insert({ questao_id: questoes[0], simulado_id: s, resposta: "C", correta: true })).error).not.toBeNull();
    expect((await b.cliente.from("simulados").insert({ concurso_id: pa.concurso, tipo: "completo" })).error).not.toBeNull();
    expect((await b.cliente.from("simulado_questoes").insert({ simulado_id: s, questao_id: questoes[0], ordem: 9 })).error).not.toBeNull();
    // assunto de outra pessoa não pode ser ligado à questão do simulado
    const sb = (await b.cliente.from("simulados").insert({ concurso_id: pb.concurso, tipo: "assunto" }).select("id").single()).data!.id;
    expect((await b.cliente.from("simulado_questoes").insert({ simulado_id: sb, questao_id: questoes[0], assunto_id: pa.assunto, ordem: 1 })).error).not.toBeNull();
  });

  it("uma resposta por questão; pode trocar antes de finalizar; a mesma questão não se repete", async () => {
    const s = await novoSimulado(a, pa);
    const base = { questao_id: questoes[0], assunto_id: pa.assunto, simulado_id: s };
    const r1 = await a.cliente.from("respostas").insert({ ...base, resposta: "E", correta: false }).select("id").single();
    expect(r1.error).toBeNull();
    expect((await a.cliente.from("respostas").insert({ ...base, resposta: "C", correta: true })).error).not.toBeNull();
    expect((await a.cliente.from("respostas").update({ resposta: "C", correta: true }).eq("id", r1.data!.id)).error).toBeNull();
    expect((await a.cliente.from("simulado_questoes").insert({ simulado_id: s, questao_id: questoes[0], ordem: 10 })).error).not.toBeNull();
  });

  it("depois de finalizado, nada muda (simulado, respostas e questões)", async () => {
    const s = await novoSimulado(a, pa);
    const r = (await a.cliente.from("respostas").insert({ questao_id: questoes[0], assunto_id: pa.assunto, simulado_id: s, resposta: "C", correta: true }).select("id").single()).data!;
    expect((await a.cliente.from("simulados").update({ finalizado_em: new Date().toISOString(), acertos: 1, erros: 0, analise: {} }).eq("id", s)).error).toBeNull();
    expect((await a.cliente.from("simulados").update({ acertos: 3 }).eq("id", s)).error?.message).toContain("finalizado");
    expect((await a.cliente.from("respostas").update({ resposta: "E", correta: false }).eq("id", r.id)).error?.message).toContain("finalizado");
    expect((await a.cliente.from("respostas").insert({ questao_id: questoes[1], assunto_id: pa.assunto, simulado_id: s, resposta: "C", correta: true })).error?.message).toContain("finalizado");
    await a.cliente.from("respostas").delete().eq("id", r.id);
    expect((await a.cliente.from("respostas").select("id").eq("id", r.id)).data).toHaveLength(1);
    await a.cliente.from("simulado_questoes").delete().eq("simulado_id", s);
    expect((await a.cliente.from("simulado_questoes").select("id").eq("simulado_id", s)).data).toHaveLength(3);
    expect((await a.cliente.from("simulado_questoes").insert({ simulado_id: s, questao_id: questoes[0], ordem: 20 })).error).not.toBeNull();
    const sel = await a.cliente.from("simulados").select("acertos").eq("id", s).single();
    expect(sel.data!.acertos).toBe(1);
  });

  it("excluir o concurso continua apagando tudo, inclusive simulados finalizados", async () => {
    const extra = await preparar(a);
    const s = await novoSimulado(a, extra);
    await a.cliente.from("respostas").insert({ questao_id: questoes[0], assunto_id: extra.assunto, simulado_id: s, resposta: "C", correta: true });
    await a.cliente.from("simulados").update({ finalizado_em: new Date().toISOString(), analise: {} }).eq("id", s);
    expect((await a.cliente.from("concursos").delete().eq("id", extra.concurso)).error).toBeNull();
    expect((await admin.from("simulados").select("id").eq("id", s)).data).toEqual([]);
    expect((await admin.from("respostas").select("id").eq("simulado_id", s)).data).toEqual([]);
  });
});

describe("revisões e relatórios semanais", () => {
  it("revisões são privadas", async () => {
    const { error } = await a.cliente.from("revisoes").insert({ assunto_id: pa.assunto, agendada_para: somarDias(hoje, 1), intervalo_dias: 1 });
    expect(error).toBeNull();
    expect((await b.cliente.from("revisoes").select("id").eq("assunto_id", pa.assunto)).data).toEqual([]);
    expect((await b.cliente.from("revisoes").insert({ assunto_id: pa.assunto, agendada_para: somarDias(hoje, 1), intervalo_dias: 1 })).error).not.toBeNull();
  });

  it("relatório é privado, único por semana e não é reescrito depois de guardado", async () => {
    const linha = { concurso_id: pa.concurso, semana_inicio: somarDias(hoje, -14), semana_fim: somarDias(hoje, -8), dados: { percentual: 50 } };
    const r = await a.cliente.from("relatorios_semanais").insert(linha).select("id").single();
    expect(r.error).toBeNull();
    expect((await a.cliente.from("relatorios_semanais").insert(linha)).error).not.toBeNull();
    await a.cliente.from("relatorios_semanais").update({ dados: { percentual: 99 } }).eq("id", r.data!.id);
    expect((await a.cliente.from("relatorios_semanais").select("dados").eq("id", r.data!.id).single()).data!.dados).toEqual({ percentual: 50 });
    expect((await b.cliente.from("relatorios_semanais").select("id")).data).toEqual([]);
    expect((await b.cliente.from("relatorios_semanais").insert({ ...linha, semana_inicio: somarDias(hoje, -7), semana_fim: somarDias(hoje, -1) })).error).not.toBeNull();
    expect((await a.cliente.from("relatorios_semanais").insert({ ...linha, semana_inicio: somarDias(hoje, -7), semana_fim: somarDias(hoje, -2) })).error).not.toBeNull();
  });
});
