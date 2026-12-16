"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/auth/sessao";
import { hojeBrasil } from "@/lib/datas";
import { calcularIncidencia } from "@/lib/analise/incidencia";
import { estimativaDominio, type Autoavaliacao } from "@/lib/desempenho/dominio";
import { gerarPlano, type AssuntoPlano } from "./gerar";

const uuid = z.uuid();
type Resultado = { ok: boolean; mensagem: string };

const AUTO_DO_NIVEL: Record<string, Autoavaliacao> = {
  iniciante: "nunca_estudei",
  basico: "basico",
  intermediario: "intermediario",
  avancado: "avancado",
};

/** Gera (ou recalcula) o plano: nova versão, a anterior fica no histórico. */
export async function gerarPlanoDeEstudos(concursoId: string, motivo?: string): Promise<Resultado> {
  await exigirUsuario();
  if (!uuid.safeParse(concursoId).success) return { ok: false, mensagem: "Concurso inválido." };
  const supabase = await criarClienteServidor();
  const { data: c } = await supabase
    .from("concursos")
    .select("id, data_prova, data_inicio, horas_por_dia, dias_semana, nivel_inicial")
    .eq("id", concursoId)
    .maybeSingle();
  if (!c) return { ok: false, mensagem: "Concurso não encontrado." };

  const [{ data: disciplinas }, { data: assuntos }, { data: analise }, { data: desempenho }, { data: diag }, { data: feitas }] = await Promise.all([
    supabase.from("disciplinas").select("id, nome, peso, qtd_questoes_prevista").eq("concurso_id", concursoId),
    supabase.from("assuntos").select("id, nome, disciplina_id, ordem, disciplinas!inner(concurso_id)").eq("disciplinas.concurso_id", concursoId).is("parent_id", null).order("ordem"),
    supabase.from("analises_incidencia").select("resultado").eq("concurso_id", concursoId).order("calculada_em", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("desempenho_assuntos").select("assunto_id, total_respondidas, total_acertos, sessoes"),
    supabase.from("diagnosticos").select("autoavaliacao").eq("concurso_id", concursoId).order("iniciado_em", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("atividades").select("assunto_id, planos!inner(concurso_id)").eq("planos.concurso_id", concursoId).eq("status", "concluida").in("tipo", ["estudo", "recuperacao"]),
  ]);
  if (!disciplinas?.length || !assuntos?.length) return { ok: false, mensagem: "Cadastre as disciplinas e os assuntos do edital antes de gerar o plano." };

  // Prioridade: última análise de incidência; sem análise, o peso do edital
  type LinhaA = { assuntoId: string; pontuacao: number };
  let linhas = ((analise?.resultado as { assuntos?: LinhaA[] } | null)?.assuntos ?? []) as LinhaA[];
  const hoje = hojeBrasil();
  if (!linhas.length)
    linhas = calcularIncidencia({
      hoje,
      dataProva: c.data_prova,
      disciplinas: disciplinas.map((d) => ({ id: d.id, nome: d.nome, peso: d.peso === null ? null : Number(d.peso), qtdPrevista: d.qtd_questoes_prevista })),
      assuntos: assuntos.map((a) => ({ id: a.id, nome: a.nome, disciplinaId: a.disciplina_id })),
      provas: [],
      questoes: [],
    }).assuntos;
  const maxPont = Math.max(1e-9, ...linhas.map((l) => l.pontuacao));
  const prioridade = new Map(linhas.map((l) => [l.assuntoId, l.pontuacao / maxPont]));
  const nomeDisciplina = new Map(disciplinas.map((d) => [d.id, d.nome]));
  const desemp = new Map((desempenho ?? []).map((d) => [d.assunto_id, d]));
  const auto = (diag?.autoavaliacao ?? {}) as Record<string, Autoavaliacao>;
  const estudados = new Set((feitas ?? []).map((f) => f.assunto_id));

  const lista: AssuntoPlano[] = assuntos.map((a) => {
    const d = desemp.get(a.id);
    return {
      id: a.id,
      nome: a.nome,
      disciplinaId: a.disciplina_id,
      disciplinaNome: nomeDisciplina.get(a.disciplina_id) ?? "",
      prioridade: Math.round((prioridade.get(a.id) ?? 0.5) * 1000) / 1000,
      dominio: estimativaDominio(
        d ? { respondidas: d.total_respondidas, acertos: d.total_acertos, sessoes: d.sessoes } : null,
        auto[a.disciplina_id] ?? AUTO_DO_NIVEL[c.nivel_inicial] ?? null,
      ),
      jaEstudado: estudados.has(a.id),
    };
  });

  const plano = gerarPlano({
    hoje,
    dataInicio: c.data_inicio,
    dataProva: c.data_prova,
    horasPorDia: Number(c.horas_por_dia),
    diasSemana: c.dias_semana,
    assuntos: lista,
  });
  if (!plano.atividades.length && plano.avisos.length && plano.fim === null) return { ok: false, mensagem: plano.avisos[0] };

  const parametros = {
    gerado_em: hoje,
    data_prova: c.data_prova,
    data_inicio: plano.inicio,
    fim: plano.fim,
    provisorio: plano.provisorio,
    horas_por_dia: Number(c.horas_por_dia),
    dias_semana: c.dias_semana,
    dias_restantes: plano.diasRestantes,
    fase_inicial: plano.faseInicial,
    fonte_prioridade: analise ? "analise_incidencia" : "peso_edital",
    resumo: plano.resumo,
    cobertura: plano.cobertura,
    sugestoes: plano.sugestoes,
    assuntos: lista.map(({ id, prioridade, dominio }) => ({ id, prioridade, dominio })),
  };
  const { error } = await supabase.rpc("criar_plano", {
    p_concurso: concursoId,
    p_parametros: parametros,
    p_avisos: plano.avisos,
    p_motivo: motivo?.trim() || null,
    p_atividades: plano.atividades,
  });
  if (error) return { ok: false, mensagem: "Não foi possível salvar o plano. Tente novamente." };
  revalidatePath(`/concursos/${concursoId}/plano`);
  revalidatePath(`/concursos/${concursoId}`);
  return { ok: true, mensagem: "Plano gerado." };
}

const STATUS = ["pendente", "concluida", "adiada", "nao_realizada"] as const;

export async function marcarAtividade(atividadeId: string, status: (typeof STATUS)[number]): Promise<Resultado> {
  await exigirUsuario();
  if (!uuid.safeParse(atividadeId).success || !STATUS.includes(status)) return { ok: false, mensagem: "Pedido inválido." };
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("atividades")
    .update({ status, concluida_em: status === "concluida" ? new Date().toISOString() : null })
    .eq("id", atividadeId)
    .select("planos!inner(concurso_id, ativo)")
    .maybeSingle();
  if (error || !data) return { ok: false, mensagem: "Atividade não encontrada." };
  const p = data.planos as unknown as { concurso_id: string };
  revalidatePath(`/concursos/${p.concurso_id}/plano`);
  return { ok: true, mensagem: "Atualizado." };
}
