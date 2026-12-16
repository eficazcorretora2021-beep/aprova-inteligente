/**
 * Classificação de domínio e de necessidade de reforço (cálculo convencional, sem IA).
 * Nunca declara domínio com poucas respostas: exige volume mínimo, várias sessões
 * e bom desempenho recente.
 */

export type StatusDominio =
  | "nao_iniciado"
  | "em_aprendizagem"
  | "em_desenvolvimento"
  | "necessita_reforco"
  | "em_revisao"
  | "dominio_consistente";

export type NivelReforco = "intensivo" | "complementar" | "acompanhar" | "manter";

/** Parâmetros iniciais configuráveis (comando mestre, seção 14). */
export const PARAMETROS_DOMINIO = {
  minimoRespostas: 10, // abaixo disso a confiança é baixa
  minimoSessoes: 2, // domínio exige consistência em sessões diferentes
  limiteIntensivo: 40,
  limiteComplementar: 60,
  limiteAcompanhar: 75,
};

export type HistoricoAssunto = {
  respondidas: number;
  acertos: number;
  sessoes: number;
  /** Percentual de acertos nas respostas mais recentes (ex.: últimas 10). */
  percentualRecente?: number | null;
  /** Dificuldade média das questões respondidas (1 a 5), quando conhecida. */
  dificuldadeMedia?: number | null;
};

export type Classificacao = {
  status: StatusDominio;
  percentual: number | null;
  confiancaBaixa: boolean;
  reforco: NivelReforco | null; // null quando a amostra é insuficiente
  explicacao: string;
};

export const percentual = (acertos: number, total: number) => (total > 0 ? Math.round((acertos / total) * 1000) / 10 : null);

export function nivelReforco(pct: number, p = PARAMETROS_DOMINIO): NivelReforco {
  if (pct < p.limiteIntensivo) return "intensivo";
  if (pct < p.limiteComplementar) return "complementar";
  if (pct < p.limiteAcompanhar) return "acompanhar";
  return "manter";
}

export function classificarDominio(h: HistoricoAssunto, p = PARAMETROS_DOMINIO): Classificacao {
  if (h.respondidas <= 0)
    return { status: "nao_iniciado", percentual: null, confiancaBaixa: true, reforco: null, explicacao: "Nenhuma questão respondida ainda." };

  const pct = percentual(h.acertos, h.respondidas)!;
  // Questões mais difíceis pesam a favor; mais fáceis, contra (ajuste pequeno, ±5 pontos).
  const ajuste = h.dificuldadeMedia ? (h.dificuldadeMedia - 3) * 2.5 : 0;
  const efetivo = Math.max(0, Math.min(100, pct + ajuste));
  const recente = h.percentualRecente ?? efetivo;

  if (h.respondidas < p.minimoRespostas) {
    return {
      status: efetivo < p.limiteComplementar ? "em_aprendizagem" : "em_desenvolvimento",
      percentual: pct,
      confiancaBaixa: true,
      reforco: null,
      explicacao: `Apenas ${h.respondidas} questão(ões) respondida(s). São necessárias pelo menos ${p.minimoRespostas} para uma avaliação confiável.`,
    };
  }

  const reforco = nivelReforco(Math.min(efetivo, recente), p);
  if (reforco === "intensivo" || reforco === "complementar")
    return { status: "necessita_reforco", percentual: pct, confiancaBaixa: false, reforco, explicacao: `Acertos de ${pct}%: precisa de reforço.` };
  if (reforco === "acompanhar")
    return { status: "em_desenvolvimento", percentual: pct, confiancaBaixa: false, reforco, explicacao: `Acertos de ${pct}%: em desenvolvimento.` };
  if (h.sessoes < p.minimoSessoes)
    return {
      status: "em_revisao",
      percentual: pct,
      confiancaBaixa: false,
      reforco,
      explicacao: `Bom resultado (${pct}%), mas em uma única sessão. É preciso confirmar em outra sessão.`,
    };
  return { status: "dominio_consistente", percentual: pct, confiancaBaixa: false, reforco, explicacao: `Acertos de ${pct}% em ${h.sessoes} sessões.` };
}

/** Estimativa de domínio de 0 a 1 usada pelo planejamento (quanto menor, mais atenção). */
export function estimativaDominio(h: HistoricoAssunto | null, autoavaliacao: Autoavaliacao | null): number {
  const auto = autoavaliacao ? VALOR_AUTOAVALIACAO[autoavaliacao] : 0.3;
  if (!h || h.respondidas === 0) return auto;
  const pct = h.acertos / h.respondidas;
  // Mistura gradual: com poucas respostas, a autoavaliação ainda pesa.
  const pesoRespostas = Math.min(1, h.respondidas / PARAMETROS_DOMINIO.minimoRespostas);
  return Math.round((pct * pesoRespostas + auto * (1 - pesoRespostas)) * 1000) / 1000;
}

export type Autoavaliacao = "nunca_estudei" | "basico" | "intermediario" | "avancado";
export const VALOR_AUTOAVALIACAO: Record<Autoavaliacao, number> = { nunca_estudei: 0.1, basico: 0.35, intermediario: 0.6, avancado: 0.8 };
export const ROTULO_AUTOAVALIACAO: Record<Autoavaliacao, string> = {
  nunca_estudei: "Nunca estudei",
  basico: "Sei o básico",
  intermediario: "Sei razoavelmente",
  avancado: "Domino bem",
};
