/**
 * Resumo do consumo de IA e de serviços externos (cálculo convencional).
 * Custo só aparece quando o provedor informou tokens; nunca é inventado.
 */
export type LinhaUso = {
  operacao: string;
  provedor: string;
  modelo: string | null;
  tokens_entrada: number | null;
  tokens_saida: number | null;
  custo_estimado_usd: number | string | null;
  reaproveitado_cache: boolean;
  duracao_ms: number | null;
  erro: string | null;
};

export type GrupoConsumo = {
  chave: string;
  chamadas: number;
  novas: number;
  reaproveitadas: number;
  erros: number;
  tokensEntrada: number;
  tokensSaida: number;
  /** null quando nenhuma chamada informou custo. */
  custoUsd: number | null;
  duracaoMediaMs: number | null;
};

export const ROTULO_OPERACAO: Record<string, string> = {
  gerar_questoes: "Questões inéditas",
  explicar_erro: "Professor: explicação do erro",
  explicacao_assunto: "Professor: explicação do assunto",
  recuperacao: "Aula de recuperação",
  mapa_mental: "Mapa mental",
  roteiro_audio: "Roteiro do áudio",
  audio_tts: "Áudio (voz)",
  busca_youtube: "Pesquisa no YouTube",
  busca_web: "Pesquisa de provas na internet",
};

function agrupar(linhas: LinhaUso[], chave: (l: LinhaUso) => string): GrupoConsumo[] {
  const m = new Map<string, LinhaUso[]>();
  for (const l of linhas) m.set(chave(l), [...(m.get(chave(l)) ?? []), l]);
  return [...m.entries()]
    .map(([k, ls]) => {
      const custos = ls.map((l) => (l.custo_estimado_usd === null ? null : Number(l.custo_estimado_usd))).filter((c): c is number => c !== null);
      const duracoes = ls.filter((l) => !l.reaproveitado_cache && l.duracao_ms !== null).map((l) => l.duracao_ms!);
      return {
        chave: k,
        chamadas: ls.length,
        novas: ls.filter((l) => !l.reaproveitado_cache).length,
        reaproveitadas: ls.filter((l) => l.reaproveitado_cache).length,
        erros: ls.filter((l) => l.erro).length,
        tokensEntrada: ls.reduce((t, l) => t + (l.tokens_entrada ?? 0), 0),
        tokensSaida: ls.reduce((t, l) => t + (l.tokens_saida ?? 0), 0),
        custoUsd: custos.length ? Math.round(custos.reduce((a, b) => a + b, 0) * 1e6) / 1e6 : null,
        duracaoMediaMs: duracoes.length ? Math.round(duracoes.reduce((a, b) => a + b, 0) / duracoes.length) : null,
      };
    })
    .sort((a, b) => b.chamadas - a.chamadas || a.chave.localeCompare(b.chave));
}

export function resumirConsumo(linhas: LinhaUso[]) {
  const [total] = agrupar(linhas, () => "total");
  return {
    total: total ?? { chave: "total", chamadas: 0, novas: 0, reaproveitadas: 0, erros: 0, tokensEntrada: 0, tokensSaida: 0, custoUsd: null, duracaoMediaMs: null },
    /** Percentual de pedidos atendidos pelo cache (economia). */
    reaproveitamento: total && total.chamadas ? Math.round((total.reaproveitadas / total.chamadas) * 1000) / 10 : null,
    porOperacao: agrupar(linhas, (l) => l.operacao),
    porModelo: agrupar(linhas.filter((l) => l.modelo), (l) => `${l.provedor} · ${l.modelo}`),
  };
}

/** Mensagem de bloqueio pelo custo do mês (limites_uso.max_custo_mes_usd), ou null. */
export function limiteCustoMes(custoMesUsd: number, maximoUsd: number | null): string | null {
  if (maximoUsd === null) return null;
  return custoMesUsd >= maximoUsd ? `O limite de custo do mês (US$ ${maximoUsd.toFixed(2)}) foi atingido. Os pedidos novos à IA voltam no próximo período.` : null;
}
