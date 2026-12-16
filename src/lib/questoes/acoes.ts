"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { criarClienteServidor } from "@/lib/supabase/server";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { exigirUsuario } from "@/lib/auth/sessao";
import { sha256Hex } from "@/lib/edital/pdf";
import { hojeBrasil } from "@/lib/datas";
import { recalcularDesempenho } from "@/lib/desempenho/recalcular";
import { estimativaDominio } from "@/lib/desempenho/dominio";
import { executarIA } from "@/lib/ia/executar";
import {
  PROMPT_VERSAO, nivelDoDominio, pedidoExplicacaoAssunto, pedidoExplicacaoErro, pedidoQuestoes, pedidoRecuperacao,
  validarExplicacaoErro, validarMaterial, validarQuestoes, type ExplicacaoErro, type Material,
} from "@/lib/ia/prompts";
import { TAMANHO_BATERIA, precisaRecuperacao, resumirBateria, selecionarBateria, tipoDaBanca, type Candidata } from "./bateria";

const uuid = z.uuid();
type Resultado = { ok: boolean; mensagem: string };

/** Atividade do usuário com o contexto necessário (assunto, disciplina, concurso, domínio). */
async function carregarAtividade(atividadeId: string) {
  if (!uuid.safeParse(atividadeId).success) return null;
  const supabase = await criarClienteServidor();
  const { data: a } = await supabase
    .from("atividades")
    .select("id, tipo, status, data, assunto_id, origem_atividade_id, plano_id, assuntos(id, nome, chave, disciplinas(nome, chave)), planos!inner(concurso_id, ativo, concursos(id, banca_nome, data_prova))")
    .eq("id", atividadeId)
    .maybeSingle();
  if (!a || !a.assunto_id || !a.assuntos) return null;
  const assunto = a.assuntos as unknown as { id: string; nome: string; chave: string; disciplinas: { nome: string; chave: string } };
  const plano = a.planos as unknown as { concurso_id: string; ativo: boolean; concursos: { id: string; banca_nome: string | null; data_prova: string | null } };
  const { data: d } = await supabase.from("desempenho_assuntos").select("total_respondidas, total_acertos, sessoes").eq("assunto_id", assunto.id).maybeSingle();
  const dominio = estimativaDominio(d ? { respondidas: d.total_respondidas, acertos: d.total_acertos, sessoes: d.sessoes } : null, null);
  return { supabase, atividade: a, assunto, disciplina: assunto.disciplinas, concurso: plano.concursos, plano, nivel: nivelDoDominio(dominio) };
}
type Contexto = NonNullable<Awaited<ReturnType<typeof carregarAtividade>>>;

/** Questões disponíveis para o assunto: as do candidato (provas dele) e o catálogo de inéditas de IA. */
async function candidatasDoAssunto(ctx: Contexto): Promise<Candidata[]> {
  const { supabase, assunto, disciplina, concurso } = ctx;
  const tipo = tipoDaBanca(concurso.banca_nome);
  const [{ data: proprias }, { data: catalogo }, { data: respondidas }, { data: reportadas }] = await Promise.all([
    supabase
      .from("questao_assuntos")
      .select("questao_id, questoes!inner(id, origem, gabarito, gabarito_status)")
      .eq("assunto_id", assunto.id)
      .not("questoes.gabarito", "is", null)
      .neq("questoes.gabarito_status", "anulada"),
    supabase.from("questoes").select("id, origem").is("owner_user_id", null).eq("origem", "inedita_ia").eq("disciplina_chave", disciplina.chave).eq("assunto_chave", assunto.chave).eq("tipo", tipo).limit(200),
    supabase.from("respostas").select("questao_id, respondida_em").order("respondida_em", { ascending: false }).limit(2000),
    supabase.from("questao_reportes").select("questao_id"),
  ]);
  const ultima = new Map<string, string>();
  for (const r of respondidas ?? []) if (!ultima.has(r.questao_id)) ultima.set(r.questao_id, r.respondida_em);
  const rep = new Set((reportadas ?? []).map((r) => r.questao_id));
  const lista: Candidata[] = [];
  for (const p of proprias ?? []) {
    const q = p.questoes as unknown as { id: string; origem: Candidata["origem"]; gabarito: string | null };
    if (q.gabarito === "ANULADA") continue;
    lista.push({ id: q.id, origem: q.origem, respondidaEm: ultima.get(q.id) ?? null, reportada: rep.has(q.id) });
  }
  for (const q of catalogo ?? []) lista.push({ id: q.id, origem: "inedita_ia", respondidaEm: ultima.get(q.id) ?? null, reportada: rep.has(q.id) });
  return lista;
}

/** Gera questões inéditas com IA e guarda no catálogo compartilhado (sem dados pessoais). */
async function gerarQuestoesIA(ctx: Contexto, userId: string): Promise<{ novas: number; erro?: string }> {
  const tipo = tipoDaBanca(ctx.concurso.banca_nome);
  const entrada = { d: ctx.disciplina.chave, a: ctx.assunto.chave, banca: ctx.concurso.banca_nome ?? null, tipo, nivel: ctx.nivel, lote: Date.now() };
  const r = await executarIA({
    userId,
    operacao: "gerar_questoes",
    entrada,
    usarCache: false, // cada pedido deve trazer questões novas
    pedido: pedidoQuestoes({ disciplina: ctx.disciplina.nome, assunto: ctx.assunto.nome, banca: ctx.concurso.banca_nome, tipo, nivel: ctx.nivel, quantidade: TAMANHO_BATERIA }),
    validar: (d) => {
      const v = validarQuestoes(d, tipo);
      return v.length ? v : null;
    },
  });
  if (!r.ok) return { novas: 0, erro: r.mensagem };
  const admin = criarClienteAdmin();
  const linhas = await Promise.all(
    r.dados.map(async (q) => ({
      owner_user_id: null,
      origem: "inedita_ia" as const,
      disciplina_chave: ctx.disciplina.chave,
      assunto_chave: ctx.assunto.chave,
      tipo,
      enunciado: q.enunciado,
      alternativas: tipo === "multipla_escolha" ? q.alternativas : null,
      gabarito: q.gabarito,
      gabarito_status: "definitivo" as const,
      gabarito_observacao: "Gabarito definido pela IA na criação da questão de treino (não é gabarito oficial).",
      comentario: q.resolucao,
      dificuldade: q.dificuldade,
      modelo_ia: r.modelo,
      prompt_versao: PROMPT_VERSAO,
      content_hash: await sha256Hex(new TextEncoder().encode(`${ctx.assunto.chave}|${q.enunciado.toLowerCase()}`)),
    })),
  );
  const { error, data } = await admin.from("questoes").upsert(linhas, { onConflict: "content_hash", ignoreDuplicates: true }).select("id");
  if (error) {
    // Índice único é por expressão: insere uma a uma ignorando duplicadas
    let novas = 0;
    for (const l of linhas) if (!(await admin.from("questoes").insert(l)).error) novas++;
    return { novas };
  }
  return { novas: data?.length ?? 0 };
}

export type EstadoBateria = Resultado & { faltam?: number };

/** Monta a bateria da atividade (uma vez). Completa com questões de IA quando faltar. */
export async function montarBateria(atividadeId: string): Promise<EstadoBateria> {
  const usuario = await exigirUsuario();
  const ctx = await carregarAtividade(atividadeId);
  if (!ctx || !["estudo", "recuperacao"].includes(ctx.atividade.tipo)) return { ok: false, mensagem: "Atividade não encontrada." };
  const { supabase } = ctx;
  const { data: ja } = await supabase.from("bateria_questoes").select("questao_id").eq("atividade_id", atividadeId);
  if (ja?.length === TAMANHO_BATERIA) return { ok: true, mensagem: "Bateria pronta.", faltam: 0 };

  // Recuperação não repete questões da bateria original
  let excluir = new Set((ja ?? []).map((x) => x.questao_id));
  if (ctx.atividade.origem_atividade_id) {
    const { data: orig } = await supabase.from("bateria_questoes").select("questao_id").eq("atividade_id", ctx.atividade.origem_atividade_id);
    excluir = new Set([...excluir, ...(orig ?? []).map((x) => x.questao_id)]);
  }
  const precisa = TAMANHO_BATERIA - (ja?.length ?? 0);
  let escolhidas = selecionarBateria(await candidatasDoAssunto(ctx), { permitirRepetidas: false, excluir }).slice(0, precisa);
  let aviso: string | undefined;
  if (escolhidas.length < precisa) {
    const g = await gerarQuestoesIA(ctx, usuario.id);
    if (g.erro) aviso = g.erro;
    escolhidas = selecionarBateria(await candidatasDoAssunto(ctx), { permitirRepetidas: false, excluir }).slice(0, precisa);
  }
  if (escolhidas.length < precisa) {
    // Último recurso: repetir questões já respondidas há mais tempo (nunca inventar)
    escolhidas = selecionarBateria(await candidatasDoAssunto(ctx), { permitirRepetidas: true, excluir }).slice(0, precisa);
  }
  const inicio = ja?.length ?? 0;
  if (escolhidas.length) {
    const { error } = await supabase
      .from("bateria_questoes")
      .insert(escolhidas.map((q, i) => ({ atividade_id: atividadeId, questao_id: q, ordem: inicio + i + 1 })));
    if (error) return { ok: false, mensagem: "Não foi possível montar a bateria." };
  }
  const faltam = precisa - escolhidas.length;
  revalidatePath(`/concursos/${ctx.concurso.id}/atividades/${atividadeId}`);
  if (faltam > 0)
    return {
      ok: escolhidas.length + inicio > 0,
      faltam,
      mensagem: `Bateria incompleta: ${TAMANHO_BATERIA - faltam} de ${TAMANHO_BATERIA} questões. ${aviso ?? "Não há questões suficientes deste assunto."} Você pode cadastrar provas anteriores ou tentar de novo mais tarde.`,
    };
  return { ok: true, mensagem: "Bateria pronta.", faltam: 0 };
}

const esquemaResposta = z.object({
  atividadeId: uuid,
  questaoId: uuid,
  resposta: z.string().trim().toUpperCase().regex(/^[A-E]$/, "Resposta inválida."),
  tempoSegundos: z.number().int().min(0).max(3600).nullable(),
});

export type Correcao = Resultado & { correta?: boolean; gabarito?: string; comentario?: string | null; respostaId?: string };

export async function responderQuestaoBateria(dados: z.input<typeof esquemaResposta>): Promise<Correcao> {
  await exigirUsuario();
  const r = esquemaResposta.safeParse(dados);
  if (!r.success) return { ok: false, mensagem: "Resposta inválida." };
  const ctx = await carregarAtividade(r.data.atividadeId);
  if (!ctx) return { ok: false, mensagem: "Atividade não encontrada." };
  const { supabase } = ctx;
  const { data: naBateria } = await supabase.from("bateria_questoes").select("id").eq("atividade_id", r.data.atividadeId).eq("questao_id", r.data.questaoId).maybeSingle();
  if (!naBateria) return { ok: false, mensagem: "Esta questão não faz parte da bateria." };
  const { data: q } = await supabase.from("questoes").select("gabarito, comentario").eq("id", r.data.questaoId).maybeSingle();
  if (!q?.gabarito || q.gabarito === "ANULADA") return { ok: false, mensagem: "Questão sem gabarito válido." };
  const { data: existente } = await supabase.from("respostas").select("id, correta").eq("atividade_id", r.data.atividadeId).eq("questao_id", r.data.questaoId).maybeSingle();
  if (existente) return { ok: true, mensagem: "Já respondida.", correta: existente.correta, gabarito: q.gabarito, comentario: q.comentario, respostaId: existente.id };
  const correta = r.data.resposta === q.gabarito;
  const { data: nova, error } = await supabase
    .from("respostas")
    .insert({ questao_id: r.data.questaoId, assunto_id: ctx.assunto.id, atividade_id: r.data.atividadeId, resposta: r.data.resposta, correta, tempo_segundos: r.data.tempoSegundos })
    .select("id")
    .single();
  if (error || !nova) return { ok: false, mensagem: "Não foi possível registrar a resposta." };
  return { ok: true, mensagem: correta ? "Certa!" : "Errada.", correta, gabarito: q.gabarito, comentario: q.comentario, respostaId: nova.id };
}

export async function finalizarBateria(atividadeId: string): Promise<Resultado> {
  await exigirUsuario();
  const ctx = await carregarAtividade(atividadeId);
  if (!ctx) return { ok: false, mensagem: "Atividade não encontrada." };
  const { supabase } = ctx;
  const { data: resp } = await supabase.from("respostas").select("correta, tempo_segundos").eq("atividade_id", atividadeId);
  if (!resp?.length) return { ok: false, mensagem: "Responda às questões antes de finalizar." };
  await supabase.from("atividades").update({ status: "concluida", concluida_em: new Date().toISOString() }).eq("id", atividadeId);
  await recalcularDesempenho(supabase, [ctx.assunto.id]);
  revalidatePath(`/concursos/${ctx.concurso.id}/atividades/${atividadeId}`);
  revalidatePath(`/concursos/${ctx.concurso.id}/plano`);
  const resumo = resumirBateria(resp);
  // Bateria feita depois de uma aula do YouTube: registra o desempenho posterior
  await supabase.from("aulas_recomendadas").update({ percentual_depois: resumo.percentual }).eq("atividade_questoes_id", atividadeId);
  return { ok: true, mensagem: `Bateria finalizada: ${resumo.acertos} de ${resumo.respondidas}.${precisaRecuperacao(resumo) ? " Recomendamos a recuperação deste assunto." : ""}` };
}

export type RespostaExplicacao = Resultado & { explicacao?: ExplicacaoErro };

/** Professor: explica por que a resposta está errada (com cache por questão e resposta). */
export async function explicarErro(respostaId: string): Promise<RespostaExplicacao> {
  const usuario = await exigirUsuario();
  if (!uuid.safeParse(respostaId).success) return { ok: false, mensagem: "Pedido inválido." };
  const supabase = await criarClienteServidor();
  const { data: r } = await supabase
    .from("respostas")
    .select("id, resposta, correta, atividade_id, questoes(id, enunciado, alternativas, gabarito, tipo)")
    .eq("id", respostaId)
    .maybeSingle();
  if (!r || r.correta || !r.atividade_id) return { ok: false, mensagem: "Resposta não encontrada." };
  const ctx = await carregarAtividade(r.atividade_id);
  if (!ctx) return { ok: false, mensagem: "Atividade não encontrada." };
  const q = r.questoes as unknown as { id: string; enunciado: string; alternativas: { letra: string; texto: string }[] | null; gabarito: string };
  const res = await executarIA({
    userId: usuario.id,
    operacao: "explicar_erro",
    entrada: { q: q.id, resposta: r.resposta, nivel: ctx.nivel },
    pedido: pedidoExplicacaoErro({
      disciplina: ctx.disciplina.nome, assunto: ctx.assunto.nome, enunciado: q.enunciado, alternativas: q.alternativas ?? [],
      gabarito: q.gabarito, resposta: r.resposta, nivel: ctx.nivel,
    }),
    validar: validarExplicacaoErro,
  });
  if (!res.ok) return { ok: false, mensagem: res.mensagem };
  await supabase.from("respostas").update({ tipo_erro: res.dados.tipo_erro }).eq("id", respostaId);
  return { ok: true, mensagem: res.reaproveitado ? "Explicação reaproveitada." : "Explicação pronta.", explicacao: res.dados };
}

/** Material de estudo do assunto (explicação antes das questões), compartilhado por assunto e nível. */
export async function gerarExplicacaoAssunto(atividadeId: string): Promise<Resultado> {
  const usuario = await exigirUsuario();
  const ctx = await carregarAtividade(atividadeId);
  if (!ctx) return { ok: false, mensagem: "Atividade não encontrada." };
  const res = await executarIA<Material>({
    userId: usuario.id,
    operacao: "explicacao_assunto",
    entrada: { d: ctx.disciplina.chave, a: ctx.assunto.chave, banca: ctx.concurso.banca_nome ?? null, nivel: ctx.nivel },
    pedido: pedidoExplicacaoAssunto({ disciplina: ctx.disciplina.nome, assunto: ctx.assunto.nome, banca: ctx.concurso.banca_nome, nivel: ctx.nivel }),
    validar: validarMaterial,
    validadeDias: 180,
  });
  if (!res.ok) return { ok: false, mensagem: res.mensagem };
  await ctx.supabase.from("materiais").insert({ assunto_id: ctx.assunto.id, atividade_id: atividadeId, tipo: "explicacao", conteudo: res.dados, cache_chave: res.chave, modelo_ia: res.modelo });
  revalidatePath(`/concursos/${ctx.concurso.id}/atividades/${atividadeId}`);
  return { ok: true, mensagem: "Explicação pronta." };
}

/**
 * Recuperação de aprendizagem: aula focada nos erros reais da bateria e nova
 * bateria de 10 questões do mesmo assunto (sem repetir as da bateria original).
 */
export async function iniciarRecuperacao(atividadeId: string): Promise<Resultado & { novaAtividadeId?: string }> {
  const usuario = await exigirUsuario();
  const ctx = await carregarAtividade(atividadeId);
  if (!ctx) return { ok: false, mensagem: "Atividade não encontrada." };
  const { supabase } = ctx;
  const { data: existente } = await supabase.from("atividades").select("id").eq("origem_atividade_id", atividadeId).maybeSingle();
  if (existente) return { ok: true, mensagem: "A recuperação já foi criada.", novaAtividadeId: existente.id };
  if (!ctx.plano.ativo) return { ok: false, mensagem: "Esta atividade é de um plano antigo. Use o plano atual." };

  const { data: erros } = await supabase.from("respostas").select("resposta, questoes(enunciado, gabarito)").eq("atividade_id", atividadeId).eq("correta", false);
  const hoje = hojeBrasil();
  const { data: nova, error } = await supabase
    .from("atividades")
    .insert({
      plano_id: ctx.atividade.plano_id, data: hoje, ordem: 99, tipo: "recuperacao", assunto_id: ctx.assunto.id, origem_atividade_id: atividadeId,
      objetivo: "Recuperação: estudar a aula focada nos seus erros e fazer uma nova bateria de 10 questões para comparar.",
      tempo_sugerido_min: 45, qtd_questoes: TAMANHO_BATERIA,
    })
    .select("id")
    .single();
  if (error || !nova)
    return {
      ok: false,
      mensagem: error?.message.includes("dois dias") ? "Faltam 2 dias ou menos para a prova: agora é hora de revisão leve, não de novas baterias." : "Não foi possível criar a recuperação.",
    };

  const lista = (erros ?? []).map((e) => {
    const q = e.questoes as unknown as { enunciado: string; gabarito: string };
    return { enunciado: q.enunciado, resposta: e.resposta, gabarito: q.gabarito };
  });
  const aula = await executarIA<Material>({
    userId: usuario.id,
    operacao: "recuperacao",
    entrada: { d: ctx.disciplina.chave, a: ctx.assunto.chave, nivel: ctx.nivel, erros: lista.map((x) => `${x.enunciado.slice(0, 200)}|${x.resposta}`) },
    pedido: pedidoRecuperacao({ disciplina: ctx.disciplina.nome, assunto: ctx.assunto.nome, nivel: ctx.nivel, erros: lista }),
    validar: validarMaterial,
  });
  if (aula.ok)
    await supabase.from("materiais").insert({ assunto_id: ctx.assunto.id, atividade_id: nova.id, tipo: "recuperacao", conteudo: aula.dados, cache_chave: aula.chave, modelo_ia: aula.modelo });
  revalidatePath(`/concursos/${ctx.concurso.id}/plano`);
  return {
    ok: true,
    novaAtividadeId: nova.id,
    mensagem: aula.ok ? "Recuperação criada para hoje." : `Recuperação criada para hoje, mas sem a aula: ${aula.mensagem}`,
  };
}

export async function reportarQuestao(questaoId: string, motivo: string): Promise<Resultado> {
  await exigirUsuario();
  if (!uuid.safeParse(questaoId).success) return { ok: false, mensagem: "Pedido inválido." };
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("questao_reportes").upsert({ questao_id: questaoId, motivo: motivo.trim().slice(0, 500) || null }, { onConflict: "user_id,questao_id" });
  if (error) return { ok: false, mensagem: "Não foi possível registrar." };
  return { ok: true, mensagem: "Obrigado! Esta questão não aparecerá mais para você." };
}
