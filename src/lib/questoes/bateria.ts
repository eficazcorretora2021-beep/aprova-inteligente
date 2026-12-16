/** Montagem da bateria de 10 questões (regra obrigatória) — cálculo convencional. */
import { bancaChave } from "@/lib/provas/banca-chave";
import type { TipoQuestao } from "@/lib/ia/prompts";

export const TAMANHO_BATERIA = 10;
/** Revisão é rápida: 5 questões. Estudo e recuperação: sempre 10 (regra obrigatória). */
import { TAMANHO_REVISAO } from "@/lib/planejamento/gerar";
export { TAMANHO_REVISAO };
export const tamanhoDaAtividade = (tipo: string) => (tipo === "revisao" ? TAMANHO_REVISAO : TAMANHO_BATERIA);

export type Candidata = {
  id: string;
  origem: "oficial" | "adaptada" | "inedita_ia";
  /** Última vez que o candidato respondeu (null = nunca). */
  respondidaEm: string | null;
  reportada: boolean;
};

const ORDEM_ORIGEM = { oficial: 0, adaptada: 1, inedita_ia: 2 } as const;

/**
 * Escolhe até 10 questões: primeiro as nunca respondidas (oficiais antes de adaptadas
 * e de inéditas de IA); só se faltar, repete as respondidas há mais tempo.
 * Questões reportadas como erradas nunca entram.
 */
export function selecionarBateria(candidatas: Candidata[], opcoes: { permitirRepetidas: boolean; excluir?: Set<string> }): string[] {
  const validas = candidatas.filter((c) => !c.reportada && !opcoes.excluir?.has(c.id));
  const novas = validas.filter((c) => !c.respondidaEm).sort((a, b) => ORDEM_ORIGEM[a.origem] - ORDEM_ORIGEM[b.origem] || a.id.localeCompare(b.id));
  const escolhidas = novas.slice(0, TAMANHO_BATERIA);
  if (escolhidas.length < TAMANHO_BATERIA && opcoes.permitirRepetidas) {
    const antigas = validas.filter((c) => c.respondidaEm).sort((a, b) => a.respondidaEm!.localeCompare(b.respondidaEm!));
    escolhidas.push(...antigas.slice(0, TAMANHO_BATERIA - escolhidas.length));
  }
  return escolhidas.map((c) => c.id);
}

/** Formato de questão compatível com a banca (Cebraspe usa certo/errado). */
export function tipoDaBanca(banca: string | null): TipoQuestao {
  return bancaChave(banca) === "cebraspe" ? "certo_errado" : "multipla_escolha";
}

export type ResumoBateria = { respondidas: number; acertos: number; percentual: number | null; tempoMedio: number | null };

export function resumirBateria(respostas: { correta: boolean; tempo_segundos: number | null }[]): ResumoBateria {
  const acertos = respostas.filter((r) => r.correta).length;
  const tempos = respostas.map((r) => r.tempo_segundos).filter((t): t is number => t !== null);
  return {
    respondidas: respostas.length,
    acertos,
    percentual: respostas.length ? Math.round((acertos / respostas.length) * 1000) / 10 : null,
    tempoMedio: tempos.length ? Math.round(tempos.reduce((a, b) => a + b, 0) / tempos.length) : null,
  };
}

/** Recuperação indicada quando o desempenho da bateria fica abaixo de 60% (faixas do comando mestre). */
export const precisaRecuperacao = (r: ResumoBateria) => r.respondidas >= 5 && (r.percentual ?? 100) < 60;
