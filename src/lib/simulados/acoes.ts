"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/auth/sessao";
import { formatarData, hojeBrasil } from "@/lib/datas";
import { recalcularDesempenho } from "@/lib/desempenho/recalcular";
import { estimativaDominio } from "@/lib/desempenho/dominio";
import { nivelDoDominio } from "@/lib/ia/prompts";
import { candidatasDoAssunto, gerarQuestoesIA, type ContextoQuestoes } from "@/lib/questoes/banco";
import { selecionarBateria } from "@/lib/questoes/bateria";
import { gerarPlanoDeEstudos } from "@/lib/planejamento/acoes";
import { analisarSimulado, distribuirAssuntos, distribuirSimulado, type RespostaSimulado } from "./distribuir";
import { LIMITES_SIMULADO, simuladoPermitido } from "./regras";

const uuid = z.uuid();
type Resultado = { ok: boolean; mensagem: string };

const esquemaCriar = z
  .object({
    concursoId: uuid,
    tipo: z.enum(["assunto", "disciplina", "conjunto", "completo"]),
    disciplinaIds: z.array(uuid).max(50).default([]),
    assuntoId: uuid.nullable().default(null),
    /** Só questões de provas reais, na proporção em que caíram; sem gerar nada com IA. */
    somenteOficiais: z.boolean().default(false),
    total: z.number().int().min(LIMITES_SIMULADO.minimo).max(LIMITES_SIMULADO.maximo).nullable().default(null),
  })
  .refine((d) => d.tipo !== "assunto" || d.assuntoId, { message: "Escolha o assunto." })
  .refine((d) => d.tipo !== "disciplina" || d.disciplinaIds.length === 1, { message: "Escolha uma disciplina." })
  .refine((d) => d.tipo !== "conjunto" || d.disciplinaIds.length >= 2, { message: "Escolha pelo menos duas disciplinas." });

/**
 * Monta um simulado com questões reais disponíveis (provas da pessoa e catálogo de inéditas).
 * Gera inéditas com IA para poucos assuntos quando faltar; se ainda faltar, o simulado sai
 * menor e a tela diz isso (nunca inventa questão nem gabarito).
 */
export async function criarSimulado(dados: z.input<typeof esquemaCriar>): Promise<Resultado & { simuladoId?: string }> {
  const usuario = await exigirUsuario();
  const p = esquemaCriar.safeParse(dados);
  if (!p.success) return { ok: false, mensagem: p.error.issues[0]?.message ?? "Dados inválidos." };
  const { concursoId, tipo, somenteOficiais } = p.data;
  const supabase = await criarClienteServidor();
  const { data: c } = await supabase.from("concursos").select("id, banca_nome, data_prova").eq("id", concursoId).maybeSingle();
  if (!c) return { ok: false, mensagem: "Concurso não encontrado." };
  const permitido = simuladoPermitido(hojeBrasil(), c.data_prova);
  if (!permitido.ok) return { ok: false, mensagem: permitido.mensagem };

  const [{ data: disciplinas }, { data: assuntos }, { data: analise }, { data: desempenho }] = await Promise.all([
    supabase.from("disciplinas").select("id, nome, chave, peso, qtd_questoes_prevista, ordem").eq("concurso_id", concursoId).order("ordem"),
    supabase.from("assuntos").select("id, nome, chave, disciplina_id, ordem, disciplinas!inner(concurso_id)").eq("disciplinas.concurso_id", concursoId).is("parent_id", null).order("ordem"),
    supabase.from("analises_incidencia").select("resultado").eq("concurso_id", concursoId).order("calculada_em", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("desempenho_assuntos").select("assunto_id, total_respondidas, total_acertos, sessoes"),
  ]);
  if (!disciplinas?.length || !assuntos?.length) return { ok: false, mensagem: "Cadastre as disciplinas e os assuntos do edital antes de montar um simulado." };

  // Escopo do simulado
  let escolhidas = disciplinas;
  let assuntosEscopo = assuntos;
  if (tipo === "assunto") {
    assuntosEscopo = assuntos.filter((a) => a.id === p.data.assuntoId);
    if (!assuntosEscopo.length) return { ok: false, mensagem: "Assunto não encontrado." };
    escolhidas = disciplinas.filter((d) => d.id === assuntosEscopo[0].disciplina_id);
  } else if (tipo === "disciplina" || tipo === "conjunto") {
    const ids = new Set(p.data.disciplinaIds);
    escolhidas = disciplinas.filter((d) => ids.has(d.id));
    if (escolhidas.length !== ids.size) return { ok: false, mensagem: "Disciplina não encontrada." };
  }
  const reais = somenteOficiais ? await oficiaisPorAssunto(supabase, concursoId) : null;
  if (reais) {
    assuntosEscopo = assuntosEscopo.filter((a) => reais.has(a.id));
    const porDisciplina = new Map<string, number>();
    for (const a of assuntosEscopo) porDisciplina.set(a.disciplina_id, (porDisciplina.get(a.disciplina_id) ?? 0) + reais.get(a.id)!);
    // A quantidade de cada disciplina segue o que caiu nas provas guardadas
    escolhidas = escolhidas.filter((d) => porDisciplina.has(d.id)).map((d) => ({ ...d, qtd_questoes_prevista: porDisciplina.get(d.id)! }));
    if (!escolhidas.length) return { ok: false, mensagem: "Ainda não há questões de provas reais com gabarito neste concurso. Busque as provas anteriores primeiro." };
  }
  const disponiveis = reais ? escolhidas.reduce((t, d) => t + (d.qtd_questoes_prevista ?? 0), 0) : Infinity;
  const totalPedido = reais ? Math.min(disponiveis, p.data.total ?? LIMITES_SIMULADO.padrao[tipo]) : p.data.total ?? (tipo === "completo" ? null : LIMITES_SIMULADO.padrao[tipo]);
  let dist = distribuirSimulado(
    escolhidas.map((d) => ({ id: d.id, nome: d.nome, peso: d.peso === null ? null : Number(d.peso), prevista: d.qtd_questoes_prevista })),
    totalPedido,
  );
  if (tipo === "completo" && !p.data.total && dist.estimada) dist = distribuirSimulado(escolhidas.map((d) => ({ id: d.id, nome: d.nome, peso: d.peso === null ? null : Number(d.peso), prevista: d.qtd_questoes_prevista })), LIMITES_SIMULADO.padrao.completo);
  if (dist.total > LIMITES_SIMULADO.maximo) return { ok: false, mensagem: `O edital prevê ${dist.total} questões. Informe um total de até ${LIMITES_SIMULADO.maximo} para o simulado.` };

  // Prioridade dos assuntos: última análise de incidência (sem análise, todos iguais)
  const linhas = ((analise?.resultado as { assuntos?: { assuntoId: string; pontuacao: number }[] } | null)?.assuntos ?? []);
  const maxPont = Math.max(1e-9, ...linhas.map((l) => l.pontuacao));
  const prioridade = new Map(linhas.map((l) => [l.assuntoId, l.pontuacao / maxPont]));
  const desemp = new Map((desempenho ?? []).map((d) => [d.assunto_id, d]));

  const usadas = new Set<string>();
  const questoes: { questao_id: string; assunto_id: string; disciplinaOrdem: number }[] = [];
  let chamadasIA = 0;
  let avisoIA: string | undefined;
  const faltaram: { disciplina: string; faltam: number }[] = [];

  for (const d of escolhidas) {
    const qtd = dist.porDisciplina.get(d.id) ?? 0;
    if (!qtd) continue;
    const doDisc = assuntosEscopo.filter((a) => a.disciplina_id === d.id);
    const porAssunto = distribuirAssuntos(qtd, doDisc.map((a) => ({ id: a.id, prioridade: reais ? reais.get(a.id)! : (prioridade.get(a.id) ?? 0.5) })));
    const candidatas = async (ctx: ContextoQuestoes) => (await candidatasDoAssunto(ctx)).filter((q) => !somenteOficiais || q.origem === "oficial");
    const contexto = (a: (typeof doDisc)[number]): ContextoQuestoes => {
      const x = desemp.get(a.id);
      return {
        supabase, assunto: { id: a.id, nome: a.nome, chave: a.chave }, disciplina: { nome: d.nome, chave: d.chave }, concurso: { banca_nome: c.banca_nome },
        nivel: nivelDoDominio(estimativaDominio(x ? { respondidas: x.total_respondidas, acertos: x.total_acertos, sessoes: x.sessoes } : null, null)),
      };
    };
    let faltamNaDisciplina = 0;
    const sobras: (typeof doDisc)[number][] = [];
    for (const a of doDisc) {
      const n = porAssunto.get(a.id) ?? 0;
      if (!n) {
        sobras.push(a);
        continue;
      }
      const ctx = contexto(a);
      let ids = selecionarBateria(await candidatas(ctx), { permitirRepetidas: false, excluir: usadas }).slice(0, n);
      if (!somenteOficiais && ids.length < n && chamadasIA < LIMITES_SIMULADO.chamadasIA) {
        chamadasIA++;
        const g = await gerarQuestoesIA(ctx, usuario.id);
        if (g.erro) avisoIA = g.erro;
        ids = selecionarBateria(await candidatas(ctx), { permitirRepetidas: false, excluir: usadas }).slice(0, n);
      }
      // Último recurso: questões já respondidas antes (as mais antigas primeiro)
      if (ids.length < n) ids = selecionarBateria(await candidatas(ctx), { permitirRepetidas: true, excluir: usadas }).slice(0, n);
      for (const id of ids) {
        usadas.add(id);
        questoes.push({ questao_id: id, assunto_id: a.id, disciplinaOrdem: d.ordem });
      }
      faltamNaDisciplina += n - ids.length;
      if (ids.length === n) sobras.push(a);
    }
    // Completa com outros assuntos da mesma disciplina, sem gerar mais IA
    for (const a of sobras) {
      if (faltamNaDisciplina <= 0) break;
      const ids = selecionarBateria(await candidatas(contexto(a)), { permitirRepetidas: false, excluir: usadas }).slice(0, faltamNaDisciplina);
      for (const id of ids) {
        usadas.add(id);
        questoes.push({ questao_id: id, assunto_id: a.id, disciplinaOrdem: d.ordem });
      }
      faltamNaDisciplina -= ids.length;
    }
    if (faltamNaDisciplina > 0) faltaram.push({ disciplina: d.nome, faltam: faltamNaDisciplina });
  }

  if (!questoes.length)
    return {
      ok: false,
      mensagem: `Não há questões disponíveis para este simulado. ${avisoIA ?? ""} Cadastre provas anteriores com gabarito ou tente de novo mais tarde.`.replace(/\s+/g, " ").trim(),
    };

  questoes.sort((a, b) => a.disciplinaOrdem - b.disciplinaOrdem);
  const { data: s, error } = await supabase
    .from("simulados")
    .insert({
      concurso_id: concursoId,
      tipo,
      distribuicao_estimada: dist.estimada,
      configuracao: {
        total_pedido: dist.total,
        total_montado: questoes.length,
        disciplinas: escolhidas.map((d) => ({ id: d.id, nome: d.nome, previstas: dist.porDisciplina.get(d.id) ?? 0 })),
        assunto_id: p.data.assuntoId,
        somente_oficiais: somenteOficiais,
        faltaram,
        aviso_ia: avisoIA ?? null,
      },
    })
    .select("id")
    .single();
  if (error || !s) return { ok: false, mensagem: "Não foi possível criar o simulado." };
  const { error: eq } = await supabase
    .from("simulado_questoes")
    .insert(questoes.map((q, i) => ({ simulado_id: s.id, questao_id: q.questao_id, assunto_id: q.assunto_id, ordem: i + 1 })));
  if (eq) {
    await supabase.from("simulados").delete().eq("id", s.id);
    return { ok: false, mensagem: "Não foi possível montar as questões do simulado." };
  }
  revalidatePath(`/concursos/${concursoId}/simulados`);
  const falta = dist.total - questoes.length;
  return {
    ok: true,
    simuladoId: s.id,
    mensagem: falta > 0
      ? `Simulado criado com ${questoes.length} de ${dist.total} questões: faltaram questões disponíveis em ${faltaram.map((f) => f.disciplina).join(", ")}.`
      : `Simulado criado com ${questoes.length} questões.`,
  };
}

/** Quantas questões reais, com gabarito válido, há em cada assunto do concurso. */
async function oficiaisPorAssunto(supabase: Awaited<ReturnType<typeof criarClienteServidor>>, concursoId: string) {
  const { data } = await supabase
    .from("questao_assuntos")
    .select("assunto_id, questoes!inner(origem, gabarito, gabarito_status)")
    .eq("concurso_id", concursoId)
    .not("assunto_id", "is", null)
    .eq("questoes.origem", "oficial")
    .not("questoes.gabarito", "is", null)
    .neq("questoes.gabarito_status", "anulada")
    .limit(5000);
  const m = new Map<string, number>();
  for (const q of data ?? []) m.set(q.assunto_id!, (m.get(q.assunto_id!) ?? 0) + 1);
  return m;
}

const esquemaResposta = z.object({
  simuladoId: uuid,
  questaoId: uuid,
  resposta: z.string().trim().toUpperCase().regex(/^[A-E]$/, "Resposta inválida."),
  tempoSegundos: z.number().int().min(0).max(3600).nullable(),
});

/** Registra (ou troca) a resposta. Sem correção até finalizar o simulado. */
export async function responderSimulado(dados: z.input<typeof esquemaResposta>): Promise<Resultado> {
  await exigirUsuario();
  const r = esquemaResposta.safeParse(dados);
  if (!r.success) return { ok: false, mensagem: "Resposta inválida." };
  const { simuladoId, questaoId, resposta, tempoSegundos } = r.data;
  const supabase = await criarClienteServidor();
  const { data: s } = await supabase.from("simulados").select("id, finalizado_em").eq("id", simuladoId).maybeSingle();
  if (!s) return { ok: false, mensagem: "Simulado não encontrado." };
  if (s.finalizado_em) return { ok: false, mensagem: "Este simulado já foi finalizado." };
  const { data: sq } = await supabase.from("simulado_questoes").select("assunto_id").eq("simulado_id", simuladoId).eq("questao_id", questaoId).maybeSingle();
  if (!sq) return { ok: false, mensagem: "Esta questão não faz parte do simulado." };
  const { data: q } = await supabase.from("questoes").select("gabarito").eq("id", questaoId).maybeSingle();
  if (!q?.gabarito || q.gabarito === "ANULADA") return { ok: false, mensagem: "Questão sem gabarito válido." };
  const correta = resposta === q.gabarito;
  const { data: existente } = await supabase.from("respostas").select("id, tempo_segundos").eq("simulado_id", simuladoId).eq("questao_id", questaoId).maybeSingle();
  if (existente) {
    const tempo = Math.min(36000, (existente.tempo_segundos ?? 0) + (tempoSegundos ?? 0));
    const { error } = await supabase.from("respostas").update({ resposta, correta, tempo_segundos: tempo, respondida_em: new Date().toISOString() }).eq("id", existente.id);
    if (error) return { ok: false, mensagem: "Não foi possível trocar a resposta." };
    return { ok: true, mensagem: "Resposta trocada." };
  }
  const { error } = await supabase
    .from("respostas")
    .insert({ questao_id: questaoId, assunto_id: sq.assunto_id, simulado_id: simuladoId, resposta, correta, tempo_segundos: tempoSegundos });
  if (error) return { ok: false, mensagem: "Não foi possível registrar a resposta." };
  return { ok: true, mensagem: "Resposta registrada." };
}

/**
 * Finaliza: corrige, guarda a análise (o simulado fica imutável), atualiza o desempenho
 * e recalcula o plano de estudos automaticamente quando já existe um plano.
 */
export async function finalizarSimulado(simuladoId: string): Promise<Resultado> {
  await exigirUsuario();
  if (!uuid.safeParse(simuladoId).success) return { ok: false, mensagem: "Pedido inválido." };
  const supabase = await criarClienteServidor();
  const { data: s } = await supabase.from("simulados").select("id, concurso_id, finalizado_em, iniciado_em").eq("id", simuladoId).maybeSingle();
  if (!s) return { ok: false, mensagem: "Simulado não encontrado." };
  if (s.finalizado_em) return { ok: true, mensagem: "Simulado já finalizado." };
  const [{ data: itens }, { data: resp }, { data: disciplinas }] = await Promise.all([
    supabase.from("simulado_questoes").select("questao_id, assunto_id, assuntos(nome, disciplina_id)").eq("simulado_id", simuladoId).order("ordem"),
    supabase.from("respostas").select("questao_id, correta, tempo_segundos").eq("simulado_id", simuladoId),
    supabase.from("disciplinas").select("id, nome, peso").eq("concurso_id", s.concurso_id),
  ]);
  if (!resp?.length) return { ok: false, mensagem: "Responda a pelo menos uma questão antes de finalizar." };
  const nomeDisc = new Map((disciplinas ?? []).map((d) => [d.id, d.nome]));
  const porQuestao = new Map(resp.map((r) => [r.questao_id, r]));
  const lista: RespostaSimulado[] = (itens ?? []).map((i) => {
    const a = i.assuntos as unknown as { nome: string; disciplina_id: string } | null;
    const r = porQuestao.get(i.questao_id);
    return {
      disciplinaId: a?.disciplina_id ?? "sem",
      disciplinaNome: (a && nomeDisc.get(a.disciplina_id)) ?? "Sem disciplina",
      assuntoId: i.assunto_id,
      assuntoNome: a?.nome ?? "Assunto removido",
      correta: !!r?.correta,
      tempo: r?.tempo_segundos ?? null,
      respondida: !!r,
    };
  });
  const tempoTotal = resp.reduce((t, r) => t + (r.tempo_segundos ?? 0), 0);
  const pesos = new Map((disciplinas ?? []).map((d) => [d.id, d.peso === null ? null : Number(d.peso)]));
  const analise = analisarSimulado(lista, pesos, tempoTotal);
  const { error } = await supabase
    .from("simulados")
    .update({
      finalizado_em: new Date().toISOString(), acertos: analise.acertos, erros: analise.erros, pontuacao: analise.pontuacao,
      tempo_total_segundos: tempoTotal, analise,
    })
    .eq("id", simuladoId);
  if (error) return { ok: false, mensagem: "Não foi possível finalizar o simulado." };
  await recalcularDesempenho(supabase, lista.map((l) => l.assuntoId ?? "").filter(Boolean));

  // Atualização automática do plano com o novo desempenho (o plano anterior fica no histórico)
  let msgPlano = "";
  const { data: plano } = await supabase.from("planos").select("id").eq("concurso_id", s.concurso_id).eq("ativo", true).maybeSingle();
  if (plano) {
    const r = await gerarPlanoDeEstudos(s.concurso_id, `Atualizado após o simulado de ${formatarData(hojeBrasil())}`);
    msgPlano = r.ok ? " Seu plano de estudos foi atualizado com este resultado." : ` O plano não foi atualizado: ${r.mensagem}`;
  }
  revalidatePath(`/concursos/${s.concurso_id}/simulados`);
  revalidatePath(`/concursos/${s.concurso_id}/simulados/${simuladoId}`);
  return { ok: true, mensagem: `Simulado finalizado: ${analise.acertos} de ${analise.total} (${analise.percentual}%).${msgPlano}` };
}

/** Exclui um simulado ainda não finalizado (os finalizados ficam no histórico). */
export async function descartarSimulado(simuladoId: string): Promise<Resultado> {
  await exigirUsuario();
  if (!uuid.safeParse(simuladoId).success) return { ok: false, mensagem: "Pedido inválido." };
  const supabase = await criarClienteServidor();
  const { data: s } = await supabase.from("simulados").select("id, concurso_id, finalizado_em").eq("id", simuladoId).maybeSingle();
  if (!s) return { ok: false, mensagem: "Simulado não encontrado." };
  if (s.finalizado_em) return { ok: false, mensagem: "Simulados finalizados ficam no histórico." };
  const { error } = await supabase.from("simulados").delete().eq("id", simuladoId);
  if (error) return { ok: false, mensagem: "Não foi possível descartar." };
  revalidatePath(`/concursos/${s.concurso_id}/simulados`);
  return { ok: true, mensagem: "Simulado descartado." };
}
