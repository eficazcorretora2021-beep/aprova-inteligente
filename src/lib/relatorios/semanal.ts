/**
 * Relatório semanal (cálculo convencional, sem IA). Ciclos de 7 dias a partir do início do treino.
 * Atividades não realizadas não penalizam: viram recomendação de recalcular o plano.
 */
import { somarDias } from "@/lib/planejamento/gerar";
import { diasEntre } from "@/lib/datas";

export type Semana = { inicio: string; fim: string; numero: number };

/** Semanas completas (fim antes de hoje), da mais antiga para a mais recente. */
export function semanasCompletas(inicioTreino: string, hoje: string, maximo = 52): Semana[] {
  const r: Semana[] = [];
  for (let n = 0; n < maximo; n++) {
    const inicio = somarDias(inicioTreino, n * 7);
    const fim = somarDias(inicio, 6);
    if (fim >= hoje) break;
    r.push({ inicio, fim, numero: n + 1 });
  }
  return r;
}

export function semanaAtual(inicioTreino: string, hoje: string): Semana | null {
  if (hoje < inicioTreino) return null;
  const n = Math.floor(diasEntre(inicioTreino, hoje) / 7);
  const inicio = somarDias(inicioTreino, n * 7);
  return { inicio, fim: somarDias(inicio, 6), numero: n + 1 };
}

export type EntradaRelatorio = {
  semana: Semana;
  atividades: { data: string; tipo: string; status: string; assuntoId: string | null; qtdQuestoes: number; tempoMin: number | null }[];
  respostas: { assuntoId: string | null; correta: boolean; tempo: number | null }[];
  assuntos: Map<string, { nome: string; disciplinaId: string }>;
  disciplinas: Map<string, string>;
  dominados: string[];
  comDificuldade: string[];
  aulasRecomendadas: number;
  aulasAssistidas: number;
  revisoesPendentes: number;
  simulados: number;
  diasAteProva: number | null;
  anterior: DadosRelatorio | null;
};

export type LinhaDisciplina = { id: string; nome: string; realizadas: number; acertos: number; percentual: number | null; percentualAnterior: number | null };

export type DadosRelatorio = {
  semana: Semana;
  disciplinasEstudadas: string[];
  assuntosEstudados: string[];
  questoesProgramadas: number;
  questoesRealizadas: number;
  corretas: number;
  incorretas: number;
  percentual: number | null;
  tempoEstudoMin: number;
  porDisciplina: LinhaDisciplina[];
  dominados: string[];
  comDificuldade: string[];
  aulasRecomendadas: number;
  aulasAssistidas: number;
  revisoesPendentes: number;
  simulados: number;
  naoRealizadas: number;
  comparacao: { questoes: number; percentual: number | null } | null;
  recomendacoes: string[];
};

const pct = (a: number, t: number) => (t ? Math.round((a / t) * 1000) / 10 : null);

export function montarRelatorio(e: EntradaRelatorio): DadosRelatorio {
  const nomeA = (id: string | null) => (id ? e.assuntos.get(id)?.nome : undefined);
  const discDe = (id: string | null) => (id ? e.assuntos.get(id)?.disciplinaId : undefined);
  const corretas = e.respostas.filter((r) => r.correta).length;
  const assuntosIds = new Set([
    ...e.respostas.map((r) => r.assuntoId).filter((x): x is string => Boolean(x)),
    ...e.atividades.filter((a) => a.status === "concluida" && a.assuntoId).map((a) => a.assuntoId!),
  ]);
  const disciplinasIds = new Set([...assuntosIds].map((a) => discDe(a)).filter((x): x is string => Boolean(x)));

  const porD = new Map<string, { realizadas: number; acertos: number }>();
  for (const r of e.respostas) {
    const d = discDe(r.assuntoId);
    if (!d) continue;
    const g = porD.get(d) ?? { realizadas: 0, acertos: 0 };
    g.realizadas++;
    if (r.correta) g.acertos++;
    porD.set(d, g);
  }
  const anteriorD = new Map((e.anterior?.porDisciplina ?? []).map((l) => [l.id, l.percentual]));
  const porDisciplina: LinhaDisciplina[] = [...new Set([...porD.keys(), ...anteriorD.keys()])]
    .filter((id) => e.disciplinas.has(id))
    .map((id) => {
      const g = porD.get(id) ?? { realizadas: 0, acertos: 0 };
      return { id, nome: e.disciplinas.get(id)!, realizadas: g.realizadas, acertos: g.acertos, percentual: pct(g.acertos, g.realizadas), percentualAnterior: anteriorD.get(id) ?? null };
    })
    .sort((a, b) => a.nome.localeCompare(b.nome));

  const tempoQuestoes = e.respostas.reduce((t, r) => t + (r.tempo ?? 0), 0) / 60;
  const tempoOutras = e.atividades.filter((a) => a.status === "concluida" && a.qtdQuestoes === 0).reduce((t, a) => t + (a.tempoMin ?? 0), 0);
  const naoRealizadas = e.atividades.filter((a) => a.status === "nao_realizada" || a.status === "pendente" || a.status === "adiada").length;
  const programadas = e.atividades.reduce((t, a) => t + a.qtdQuestoes, 0);
  const percentual = pct(corretas, e.respostas.length);

  const recomendacoes: string[] = [];
  if (naoRealizadas) recomendacoes.push(`${naoRealizadas} atividade(s) da semana não foram feitas. Sem problema: recalcule o plano para redistribuir o que ficou para trás.`);
  if (programadas >= 20 && e.respostas.length < programadas / 2)
    recomendacoes.push("Você fez menos da metade das questões programadas. Se o tempo diário estiver alto para a sua rotina, ajuste as horas por dia no cadastro do concurso e recalcule o plano.");
  if (e.comDificuldade.length) recomendacoes.push(`Use o reforço (aulas, mapa mental e áudio) em: ${e.comDificuldade.slice(0, 5).join(", ")}.`);
  if (percentual !== null && percentual < 60) recomendacoes.push("Seu aproveitamento ficou abaixo de 60%: priorize as recuperações e as revisões antes de avançar para assuntos novos.");
  if (e.revisoesPendentes) recomendacoes.push(`${e.revisoesPendentes} revisão(ões) estão pendentes: faça-as primeiro, elas são curtas.`);
  if (!e.simulados && e.diasAteProva !== null && e.diasAteProva > 2 && e.diasAteProva <= 90) recomendacoes.push("Nenhum simulado nesta semana: faça um simulado para treinar o tempo de prova.");
  if (!e.respostas.length && !naoRealizadas) recomendacoes.push("Nenhuma questão respondida nesta semana. Comece pelas atividades de hoje no plano.");
  if (!recomendacoes.length) recomendacoes.push("Boa semana! Mantenha o ritmo e as revisões.");

  return {
    semana: e.semana,
    disciplinasEstudadas: [...disciplinasIds].map((d) => e.disciplinas.get(d)!).filter(Boolean).sort(),
    assuntosEstudados: [...assuntosIds].map((a) => nomeA(a)!).filter(Boolean).sort(),
    questoesProgramadas: programadas,
    questoesRealizadas: e.respostas.length,
    corretas,
    incorretas: e.respostas.length - corretas,
    percentual,
    tempoEstudoMin: Math.round(tempoQuestoes + tempoOutras),
    porDisciplina,
    dominados: e.dominados,
    comDificuldade: e.comDificuldade,
    aulasRecomendadas: e.aulasRecomendadas,
    aulasAssistidas: e.aulasAssistidas,
    revisoesPendentes: e.revisoesPendentes,
    simulados: e.simulados,
    naoRealizadas,
    comparacao: e.anterior
      ? {
          questoes: e.respostas.length - e.anterior.questoesRealizadas,
          percentual: percentual !== null && e.anterior.percentual !== null ? Math.round((percentual - e.anterior.percentual) * 10) / 10 : null,
        }
      : null,
    recomendacoes,
  };
}

/**
 * Versão do plano que valia em cada dia (a mais recente criada até aquele dia),
 * para contar só o que estava programado de fato, sem somar versões antigas.
 */
export function planoDoDia(planos: { id: string; criadoEm: string }[], dia: string): string | null {
  const ordenados = [...planos].sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));
  let escolhido: string | null = ordenados[0]?.id ?? null;
  for (const p of ordenados) if (p.criadoEm <= dia) escolhido = p.id;
  return escolhido;
}

/**
 * Assuntos dominados e com dificuldade NA SEMANA, pelas respostas dela:
 * dominado = pelo menos 5 respostas e 80% ou mais; dificuldade = pelo menos 3 respostas e menos de 60%.
 */
export function classificarAssuntosDaSemana(respostas: { assuntoId: string | null; correta: boolean }[], nomes: Map<string, { nome: string }>) {
  const m = new Map<string, { t: number; a: number }>();
  for (const r of respostas) {
    if (!r.assuntoId || !nomes.has(r.assuntoId)) continue;
    const g = m.get(r.assuntoId) ?? { t: 0, a: 0 };
    g.t++;
    if (r.correta) g.a++;
    m.set(r.assuntoId, g);
  }
  const dominados: string[] = [];
  const comDificuldade: string[] = [];
  for (const [id, g] of m) {
    const p = g.a / g.t;
    if (g.t >= 5 && p >= 0.8) dominados.push(nomes.get(id)!.nome);
    else if (g.t >= 3 && p < 0.6) comDificuldade.push(nomes.get(id)!.nome);
  }
  return { dominados: dominados.sort(), comDificuldade: comDificuldade.sort() };
}

/** Limites do dia no fuso de Brasília (UTC-3, sem horário de verão desde 2019), em ISO. */
export const inicioDoDiaBR = (dia: string) => `${dia}T00:00:00-03:00`;
