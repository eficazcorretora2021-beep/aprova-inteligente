import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { diasEntre } from "@/lib/datas";
import { somarDias } from "@/lib/planejamento/gerar";
import {
  classificarAssuntosDaSemana, inicioDoDiaBR, montarRelatorio, planoDoDia, semanaAtual, semanasCompletas, type DadosRelatorio, type Semana,
} from "./semanal";

const dataBR = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));

/** Quantas semanas antigas, no máximo, são calculadas de uma vez (o resto na próxima visita). */
const MAXIMO_POR_VISITA = 8;

/** Filtra linhas ligadas a assuntos do concurso (sem listas longas de ids na URL). */
const DO_CONCURSO = "assuntos!inner(disciplinas!inner(concurso_id))";
const FILTRO = "assuntos.disciplinas.concurso_id";

export type Relatorios = { inicioTreino: string | null; semanas: DadosRelatorio[]; atual: DadosRelatorio | null; pendentes: number };

/**
 * Relatórios semanais do concurso. As semanas completas são calculadas uma única vez e guardadas
 * (não são reescritas depois); a semana em andamento é calculada na hora e não é guardada.
 */
export async function carregarRelatorios(supabase: SupabaseClient, concursoId: string, hoje: string): Promise<Relatorios> {
  const [{ data: c }, { data: planos }, { data: guardados }, { data: disciplinas }, { data: assuntos }] = await Promise.all([
    supabase.from("concursos").select("id, data_inicio, data_prova").eq("id", concursoId).maybeSingle(),
    supabase.from("planos").select("id, created_at, parametros").eq("concurso_id", concursoId).order("created_at"),
    supabase.from("relatorios_semanais").select("semana_inicio, dados").eq("concurso_id", concursoId).order("semana_inicio"),
    supabase.from("disciplinas").select("id, nome").eq("concurso_id", concursoId),
    supabase.from("assuntos").select("id, nome, disciplina_id, disciplinas!inner(concurso_id)").eq("disciplinas.concurso_id", concursoId),
  ]);
  if (!c || !planos?.length) return { inicioTreino: null, semanas: [], atual: null, pendentes: 0 };
  const primeiro = planos[0];
  const inicioTreino = c.data_inicio ?? (primeiro.parametros as { data_inicio?: string } | null)?.data_inicio ?? dataBR(primeiro.created_at);
  const listaPlanos = planos.map((p) => ({ id: p.id, criadoEm: dataBR(p.created_at) }));
  const mapaAssuntos = new Map((assuntos ?? []).map((a) => [a.id, { nome: a.nome, disciplinaId: a.disciplina_id }]));
  const mapaDisc = new Map((disciplinas ?? []).map((d) => [d.id, d.nome]));

  const calcular = async (semana: Semana, anterior: DadosRelatorio | null): Promise<DadosRelatorio> => {
    const de = inicioDoDiaBR(semana.inicio);
    const ate = inicioDoDiaBR(somarDias(semana.fim, 1));
    const [{ data: ativ }, { data: resp }, { data: aulasRec }, { data: aulasAss }, { data: sims }] = await Promise.all([
      supabase.from("atividades").select("plano_id, data, tipo, status, assunto_id, qtd_questoes, tempo_sugerido_min, planos!inner(concurso_id)").eq("planos.concurso_id", concursoId).gte("data", semana.inicio).lte("data", semana.fim),
      supabase.from("respostas").select(`assunto_id, correta, tempo_segundos, ${DO_CONCURSO}`).eq(FILTRO, concursoId).gte("respondida_em", de).lt("respondida_em", ate),
      supabase.from("aulas_recomendadas").select(`id, ${DO_CONCURSO}`).eq(FILTRO, concursoId).gte("created_at", de).lt("created_at", ate),
      supabase.from("aulas_recomendadas").select(`id, ${DO_CONCURSO}`).eq(FILTRO, concursoId).gte("assistida_em", de).lt("assistida_em", ate),
      supabase.from("simulados").select("id").eq("concurso_id", concursoId).gte("finalizado_em", de).lt("finalizado_em", ate),
    ]);
    // Só conta a versão do plano que valia em cada dia (versões antigas não somam)
    const atividades = (ativ ?? [])
      .filter((a) => planoDoDia(listaPlanos, a.data) === a.plano_id)
      .map((a) => ({ data: a.data, tipo: a.tipo, status: a.status, assuntoId: a.assunto_id, qtdQuestoes: a.qtd_questoes ?? 0, tempoMin: a.tempo_sugerido_min }));
    const respostas = (resp ?? []).map((r) => ({ assuntoId: r.assunto_id, correta: r.correta, tempo: r.tempo_segundos }));
    const { dominados, comDificuldade } = classificarAssuntosDaSemana(respostas, mapaAssuntos);
    return montarRelatorio({
      semana, atividades, respostas, assuntos: mapaAssuntos, disciplinas: mapaDisc, dominados, comDificuldade,
      aulasRecomendadas: aulasRec?.length ?? 0, aulasAssistidas: aulasAss?.length ?? 0, revisoesPendentes: atividades.filter((a) => a.tipo === "revisao" && a.status !== "concluida").length,
      simulados: sims?.length ?? 0, diasAteProva: c.data_prova ? diasEntre(semana.fim, c.data_prova) : null, anterior,
    });
  };

  const prontos = new Map((guardados ?? []).map((g) => [g.semana_inicio, g.dados as DadosRelatorio]));
  const completas = semanasCompletas(inicioTreino, hoje);
  const semanas: DadosRelatorio[] = [];
  let anterior: DadosRelatorio | null = null;
  let calculadas = 0;
  let pendentes = 0;
  for (const s of completas) {
    let d = prontos.get(s.inicio) ?? null;
    if (!d) {
      if (calculadas >= MAXIMO_POR_VISITA) {
        pendentes++;
        continue;
      }
      d = await calcular(s, anterior);
      calculadas++;
      // Guarda uma única vez; se outra aba já guardou, vale a versão guardada
      await supabase.from("relatorios_semanais").upsert({ concurso_id: concursoId, semana_inicio: s.inicio, semana_fim: s.fim, dados: d }, { onConflict: "concurso_id,semana_inicio", ignoreDuplicates: true });
    }
    semanas.push(d);
    anterior = d;
  }
  const sa = semanaAtual(inicioTreino, hoje);
  const atual = sa ? await calcular(sa, anterior) : null;
  return { inicioTreino, semanas, atual, pendentes };
}
