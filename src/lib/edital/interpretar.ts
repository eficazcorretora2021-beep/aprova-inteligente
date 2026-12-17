import { sugerirBanca } from "./banca";
import { extrairConteudoProgramatico, type DisciplinaLida } from "./conteudo-programatico";
import { detectarDataProva, type ResultadoData } from "./data-prova";
import { normalizarTexto } from "./texto";

export type Interpretacao = {
  versao: 1;
  metodo: "regras" | "ia";
  /** Cargo como escrito no edital (leitura com IA). */
  cargoEdital?: string | null;
  /** Cargo do concurso usado na leitura com IA. */
  cargoPedido?: string;
  dataProva: ResultadoData;
  banca: { sigla: string; nome: string; mencoes: number } | null;
  disciplinas: DisciplinaLida[];
  conteudoEncontrado: boolean;
  avisos: string[];
};

/** Interpretação por regras (sem IA, sem custo). */
export function interpretarEdital(textoBruto: string): Interpretacao {
  const texto = normalizarTexto(textoBruto);
  const conteudo = extrairConteudoProgramatico(texto);
  const dataProva = detectarDataProva(texto);
  const avisos = [...conteudo.avisos];
  if (dataProva.confianca === "nenhuma") avisos.unshift("A data da prova não foi encontrada no edital. Você pode informar depois; o planejamento será provisório.");
  else if (dataProva.confianca === "baixa") avisos.unshift("Encontramos mais de uma data possível para a prova. Confira e escolha a correta.");
  return {
    versao: 1,
    metodo: "regras",
    dataProva,
    banca: sugerirBanca(texto),
    disciplinas: conteudo.disciplinas,
    conteudoEncontrado: conteudo.encontrado,
    avisos,
  };
}
