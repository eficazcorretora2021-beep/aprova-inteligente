export const META_PROVAS = 10;

export type ProvaParaRelevancia = {
  id: string;
  mesmoCargo: boolean;
  mesmoOrgao: boolean;
  mesmaArea: boolean;
  bancaChave: string | null;
  ano: number | null;
};

/**
 * Relevância (1 a 5) seguindo a ordem do comando mestre:
 * mesmo cargo e instituição > cargo equivalente > mesma banca e área > demais.
 */
export function calcularRelevancia(p: ProvaParaRelevancia, bancaDoConcurso: string | null): number {
  const mesmaBanca = Boolean(bancaDoConcurso && p.bancaChave && p.bancaChave === bancaDoConcurso);
  if (p.mesmoCargo && p.mesmoOrgao) return 5;
  if (p.mesmoCargo) return 4;
  if (mesmaBanca && (p.mesmaArea || p.mesmoOrgao)) return 3;
  if (mesmaBanca || p.mesmaArea || p.mesmoOrgao) return 2;
  return 1;
}

export type AvaliacaoAmostra = {
  selecionadas: string[]; // ids na ordem de prioridade, até a meta
  avisos: string[];
  bancas: string[];
  misturaBancas: boolean;
};

/** Ordena por relevância e recência, limita à meta e gera os avisos de amostra. */
export function selecionarProvas(
  provas: (ProvaParaRelevancia & { relevancia: number; bancaNome: string | null })[],
  bancaDoConcurso: string | null,
): AvaliacaoAmostra {
  const ordenadas = [...provas].sort((a, b) => b.relevancia - a.relevancia || (b.ano ?? 0) - (a.ano ?? 0));
  const selecionadas = ordenadas.slice(0, META_PROVAS);
  const bancas = [...new Set(selecionadas.map((p) => p.bancaNome ?? "Banca não informada"))];
  const avisos: string[] = [];
  if (!selecionadas.length) {
    avisos.push("Nenhuma prova anterior foi adicionada. A prioridade dos assuntos usará apenas o peso das disciplinas no edital.");
  } else if (selecionadas.length < META_PROVAS) {
    avisos.push(`Foram analisadas ${selecionadas.length} prova(s), abaixo da meta de ${META_PROVAS}. A análise tem confiança limitada.`);
  }
  const outrasBancas = selecionadas.filter((p) => bancaDoConcurso && p.bancaChave !== bancaDoConcurso).length;
  const misturaBancas = bancas.length > 1;
  if (misturaBancas)
    avisos.push(
      `A amostra mistura bancas diferentes (${bancas.join(", ")}). ${outrasBancas ? `${outrasBancas} prova(s) não são da banca do seu concurso. ` : ""}Cada banca cobra os assuntos de um jeito.`,
    );
  if (provas.length > META_PROVAS) avisos.push(`Há ${provas.length} provas; usamos as ${META_PROVAS} mais relevantes.`);
  return { selecionadas: selecionadas.map((p) => p.id), avisos, bancas, misturaBancas };
}
