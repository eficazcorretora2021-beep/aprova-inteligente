/** Dados mínimos para rotular a origem de uma questão. */
export type QuestaoComOrigem = {
  origem: "oficial" | "adaptada" | "inedita_ia";
  ano: number | null;
  provas: { nome: string; ano: number | null } | null;
};

/** Rótulo obrigatório de origem: nunca apresentar inédita como oficial. */
export function rotuloOrigem(q: QuestaoComOrigem): { rotulo: string; aviso: string | null } {
  if (q.origem === "oficial") {
    const ano = q.provas?.ano ?? q.ano;
    return { rotulo: `Questão oficial · ${q.provas?.nome ?? "prova cadastrada"}${ano ? ` (${ano})` : ""}`, aviso: null };
  }
  if (q.origem === "adaptada") return { rotulo: "Questão adaptada de prova", aviso: "Adaptada de uma questão de prova; não é o texto oficial." };
  return {
    rotulo: "Inédita criada por IA para treino",
    aviso: "Questão inédita criada por inteligência artificial para treino. Não é questão oficial de prova e pode conter erro: se achar algo errado, reporte.",
  };
}

export const formatarTempo = (s: number) => (s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`);
export const textoResposta = (tipo: string, l: string) => (tipo === "certo_errado" ? (l === "C" ? "Certo" : l === "E" ? "Errado" : l) : l);
