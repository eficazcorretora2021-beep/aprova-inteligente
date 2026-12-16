/**
 * Revisão espaçada inteligente (cálculo convencional, sem IA).
 * Intervalos iniciais configuráveis: 1, 7, 15 e 30 dias.
 * - Errou de novo (abaixo de 60%): antecipa, volta para revisão no dia seguinte.
 * - Resultado médio (60% a 79%): repete o mesmo intervalo.
 * - Bom resultado (80% ou mais): avança; com domínio consistente, amplia o intervalo.
 * Nunca agenda depois do último dia de treino (os 2 dias antes da prova são só revisão leve).
 */
import { somarDias } from "@/lib/planejamento/gerar";
import { diasEntre } from "@/lib/datas";

export const INTERVALOS_REVISAO = [1, 7, 15, 30];
export const PARAMETROS_REVISAO = { limiteErro: 60, limiteBom: 80, fatorDominio: 1.5, maximoDias: 60 };

export type EstadoRevisao = { numero: number; intervalo: number };

export function proximaRevisao(
  anterior: EstadoRevisao | null,
  percentual: number | null,
  dominioConsistente: boolean,
  intervalos = INTERVALOS_REVISAO,
  p = PARAMETROS_REVISAO,
): EstadoRevisao & { motivo: "inicio" | "antecipada" | "mantida" | "avancou" | "ampliada" } {
  if (!anterior || percentual === null) return { numero: 1, intervalo: intervalos[0], motivo: "inicio" };
  if (percentual < p.limiteErro) return { numero: 1, intervalo: intervalos[0], motivo: "antecipada" };
  if (percentual < p.limiteBom) return { numero: anterior.numero, intervalo: anterior.intervalo, motivo: "mantida" };
  const numero = anterior.numero + 1;
  const base = intervalos[numero - 1] ?? Math.min(p.maximoDias, (intervalos.at(-1) ?? 30) * 2);
  if (dominioConsistente) return { numero, intervalo: Math.min(p.maximoDias, Math.round(Math.max(base, anterior.intervalo) * p.fatorDominio)), motivo: "ampliada" };
  return { numero, intervalo: base, motivo: "avancou" };
}

/** Último dia permitido para revisões com questões: 3 dias antes da prova. */
export const ultimoDiaDeTreino = (dataProva: string | null) => (dataProva ? somarDias(dataProva, -3) : null);

/**
 * Data da próxima revisão a partir de hoje. Se passar do último dia de treino,
 * encurta para caber; se nem amanhã couber, não agenda (null).
 */
export function dataDaRevisao(hoje: string, intervalo: number, dataProva: string | null): string | null {
  const desejada = somarDias(hoje, intervalo);
  const limite = ultimoDiaDeTreino(dataProva);
  if (!limite) return desejada;
  if (desejada <= limite) return desejada;
  return diasEntre(hoje, limite) >= 1 ? limite : null;
}

export const DESCRICAO_MOTIVO = {
  inicio: "Primeira revisão no dia seguinte ao estudo.",
  antecipada: "Você errou bastante: a revisão foi antecipada para amanhã.",
  mantida: "Resultado médio: a próxima revisão mantém o mesmo intervalo.",
  avancou: "Bom resultado: o intervalo até a próxima revisão aumentou.",
  ampliada: "Domínio consistente: o intervalo foi ampliado.",
} as const;
