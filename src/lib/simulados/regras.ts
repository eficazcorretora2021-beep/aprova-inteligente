import { diasEntre } from "@/lib/datas";

/** Limites dos simulados (cálculo convencional, sem IA). */
export const LIMITES_SIMULADO = {
  minimo: 5,
  maximo: 120,
  /** Total padrão quando a pessoa não informa (o completo usa o edital quando ele informa as quantidades). */
  padrao: { assunto: 10, disciplina: 20, conjunto: 30, completo: 60 } as const,
  /** No máximo esta quantidade de pedidos de questões à IA por simulado (plano gratuito). */
  chamadasIA: 4,
};

export const ROTULO_TIPO_SIMULADO: Record<string, string> = {
  assunto: "Por assunto",
  disciplina: "Por disciplina",
  conjunto: "Conjunto de disciplinas",
  completo: "Simulado completo",
};

/**
 * Nos 2 últimos dias antes da prova (e depois dela) não se montam simulados novos:
 * é período de revisão leve, descanso e organização.
 */
export function simuladoPermitido(hoje: string, dataProva: string | null): { ok: true } | { ok: false; mensagem: string } {
  if (!dataProva) return { ok: true };
  const dias = diasEntre(hoje, dataProva);
  if (dias < 0) return { ok: false, mensagem: "A prova deste concurso já passou." };
  if (dias <= 2) return { ok: false, mensagem: "Faltam 2 dias ou menos para a prova: agora é hora de revisão leve e descanso, não de simulados." };
  return { ok: true };
}

/** Variação entre dois percentuais, para comparar simulados (null quando não há anterior). */
export function variacao(atual: number, anterior: number | null | undefined): number | null {
  if (anterior === null || anterior === undefined) return null;
  return Math.round((atual - anterior) * 10) / 10;
}
