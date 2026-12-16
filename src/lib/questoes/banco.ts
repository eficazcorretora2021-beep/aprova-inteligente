import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { sha256Hex } from "@/lib/edital/pdf";
import { executarIA } from "@/lib/ia/executar";
import { PROMPT_VERSAO, pedidoQuestoes, validarQuestoes, type Nivel } from "@/lib/ia/prompts";
import { TAMANHO_BATERIA, tipoDaBanca, type Candidata } from "./bateria";

/** O que é preciso para buscar ou gerar questões de um assunto (usado por baterias e simulados). */
export type ContextoQuestoes = {
  supabase: SupabaseClient;
  assunto: { id: string; nome: string; chave: string };
  disciplina: { nome: string; chave: string };
  concurso: { banca_nome: string | null };
  nivel: Nivel;
};
type Contexto = ContextoQuestoes;

/** Questões disponíveis para o assunto: as do candidato (provas dele) e o catálogo de inéditas de IA. */
export async function candidatasDoAssunto(ctx: Contexto): Promise<Candidata[]> {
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
export async function gerarQuestoesIA(ctx: Contexto, userId: string): Promise<{ novas: number; erro?: string }> {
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

