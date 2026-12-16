/**
 * Escolha das questões do diagnóstico e cálculo do resultado (sem IA).
 * Só entram questões com gabarito conhecido e não anuladas.
 */
import { classificarDominio, percentual, type Classificacao } from "@/lib/desempenho/dominio";

export const QUESTOES_POR_DISCIPLINA = 5;
export const MAXIMO_DIAGNOSTICO = 30;

export type QuestaoDisponivel = {
  id: string;
  disciplinaId: string;
  assuntoId: string | null;
  gabarito: string | null;
  gabaritoStatus: string;
  /** Prioridade do assunto (0..1), para cobrir primeiro o que mais cai. */
  prioridade: number;
};

export function questaoAvaliavel(q: Pick<QuestaoDisponivel, "gabarito" | "gabaritoStatus">): boolean {
  return Boolean(q.gabarito) && q.gabarito !== "ANULADA" && q.gabaritoStatus !== "anulada" && q.gabaritoStatus !== "desconhecido";
}

/**
 * Até 5 questões por disciplina, espalhadas por assuntos diferentes (os mais
 * prioritários primeiro). Ordem final intercalada entre disciplinas.
 */
export function selecionarQuestoesDiagnostico(questoes: QuestaoDisponivel[], jaRespondidas: Set<string> = new Set()): string[] {
  const porDisciplina = new Map<string, QuestaoDisponivel[]>();
  for (const q of questoes) {
    if (!questaoAvaliavel(q) || jaRespondidas.has(q.id)) continue;
    porDisciplina.set(q.disciplinaId, [...(porDisciplina.get(q.disciplinaId) ?? []), q]);
  }
  const escolhidasPorDisciplina: string[][] = [];
  for (const lista of porDisciplina.values()) {
    const ordenadas = [...lista].sort((a, b) => b.prioridade - a.prioridade || a.id.localeCompare(b.id));
    const escolhidas: QuestaoDisponivel[] = [];
    const assuntosUsados = new Set<string | null>();
    // 1ª passada: um assunto diferente por questão; 2ª: completa se faltar
    for (const passo of [0, 1]) {
      for (const q of ordenadas) {
        if (escolhidas.length >= QUESTOES_POR_DISCIPLINA) break;
        if (escolhidas.includes(q)) continue;
        if (passo === 0 && assuntosUsados.has(q.assuntoId)) continue;
        escolhidas.push(q);
        assuntosUsados.add(q.assuntoId);
      }
    }
    escolhidasPorDisciplina.push(escolhidas.map((q) => q.id));
  }
  const saida: string[] = [];
  for (let i = 0; i < QUESTOES_POR_DISCIPLINA; i++)
    for (const lista of escolhidasPorDisciplina) if (lista[i] && saida.length < MAXIMO_DIAGNOSTICO) saida.push(lista[i]);
  return saida;
}

export type RespostaDiagnostico = { disciplinaId: string; assuntoId: string | null; correta: boolean; tempoSegundos: number | null };

export type ResultadoGrupo = { id: string; respondidas: number; acertos: number; percentual: number | null; tempoMedio: number | null; classificacao: Classificacao };

export type ResultadoDiagnostico = {
  respondidas: number;
  acertos: number;
  percentual: number | null;
  disciplinas: ResultadoGrupo[];
  assuntos: ResultadoGrupo[];
  avisos: string[];
};

function agrupar(respostas: RespostaDiagnostico[], chave: (r: RespostaDiagnostico) => string | null): ResultadoGrupo[] {
  const mapa = new Map<string, RespostaDiagnostico[]>();
  for (const r of respostas) {
    const k = chave(r);
    if (k) mapa.set(k, [...(mapa.get(k) ?? []), r]);
  }
  return [...mapa.entries()].map(([id, lista]) => {
    const acertos = lista.filter((r) => r.correta).length;
    const tempos = lista.map((r) => r.tempoSegundos).filter((t): t is number => t !== null);
    return {
      id,
      respondidas: lista.length,
      acertos,
      percentual: percentual(acertos, lista.length),
      tempoMedio: tempos.length ? Math.round(tempos.reduce((a, b) => a + b, 0) / tempos.length) : null,
      classificacao: classificarDominio({ respondidas: lista.length, acertos, sessoes: 1 }),
    };
  });
}

export function resultadoDiagnostico(respostas: RespostaDiagnostico[]): ResultadoDiagnostico {
  const acertos = respostas.filter((r) => r.correta).length;
  const avisos = [
    "O diagnóstico tem poucas questões por assunto. Ele serve para começar o plano, não para afirmar que você domina ou não um assunto.",
  ];
  if (!respostas.length) avisos.unshift("Nenhuma questão foi respondida; o plano usará só a sua autoavaliação.");
  return {
    respondidas: respostas.length,
    acertos,
    percentual: percentual(acertos, respostas.length),
    disciplinas: agrupar(respostas, (r) => r.disciplinaId),
    assuntos: agrupar(respostas, (r) => r.assuntoId),
    avisos,
  };
}
