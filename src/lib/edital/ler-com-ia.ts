import "server-only";
import { executarIA } from "@/lib/ia/executar";
import { obterProvedorIA } from "@/lib/ia/config";
import type { Interpretacao } from "./interpretar";
import { SCHEMA_LEITURA, SISTEMA_LEITURA, VERSAO_LEITURA_IA, montarPedidoLeitura, validarLeituraIA, type LeituraIA } from "./ia";
import { normalizarTexto } from "./texto";

export const iaDisponivel = () => obterProvedorIA() !== null;

/**
 * Lê o edital com IA para o cargo da pessoa e junta com a leitura por regras.
 * Se a IA não estiver disponível ou não achar o cargo, devolve a leitura por regras com um aviso.
 */
export async function lerEditalComIA(p: {
  userId: string;
  sha: string;
  textoBruto: string;
  cargo: string;
  regras: Interpretacao;
}): Promise<Interpretacao> {
  const texto = normalizarTexto(p.textoBruto);
  const r = await executarIA<LeituraIA>({
    userId: p.userId,
    operacao: "leitura_edital",
    // O edital é público; a entrada é o hash do arquivo e o cargo (sem dados pessoais)
    entrada: { sha: p.sha, cargo: p.cargo.trim().toLowerCase(), versao: VERSAO_LEITURA_IA },
    pedido: { sistema: SISTEMA_LEITURA, usuario: montarPedidoLeitura(texto, p.cargo), schema: SCHEMA_LEITURA, maxTokens: 24_000 },
    validar: (d) => validarLeituraIA(d, texto),
    validadeDias: 180,
  });

  if (!r.ok) {
    return { ...p.regras, avisos: [`A leitura com IA não pôde ser feita agora (${r.mensagem}) Mostramos a leitura automática simples; confira com atenção.`, ...p.regras.avisos] };
  }
  const l = r.dados;
  if (!l.cargoNoEdital || !l.disciplinas.length) {
    const lista = l.cargosEncontrados.length ? ` Cargos que aparecem no edital: ${l.cargosEncontrados.slice(0, 15).join("; ")}.` : "";
    return {
      ...p.regras,
      avisos: [`Não encontramos o cargo "${p.cargo}" neste edital.${lista} Confira o nome do cargo em "Editar dados" e envie o edital de novo.`, ...p.regras.avisos],
    };
  }

  const avisos: string[] = [];
  avisos.push(`Lemos o conteúdo do cargo "${l.cargoNoEdital}" com IA e conferimos cada assunto no texto do edital. Confira e clique em salvar.`);
  if (l.descartados) avisos.push(`${l.descartados} item(ns) sugerido(s) pela IA não foram encontrados no edital e ficaram de fora.`);
  if (l.disciplinas.some((d) => d.qtdQuestoes === null)) avisos.push("A quantidade de questões de alguma disciplina não foi confirmada no edital. Preencha se souber.");

  const candidatosRegras = p.regras.dataProva.candidatos.filter((c) => c.data !== l.dataProva?.data);
  const dataProva: Interpretacao["dataProva"] = l.dataProva
    ? { data: l.dataProva.data, trecho: l.dataProva.trecho, confianca: "alta", candidatos: [{ data: l.dataProva.data, trecho: l.dataProva.trecho, pontuacao: 10 }, ...candidatosRegras] }
    : p.regras.dataProva;
  if (!l.dataProva) avisos.push("A data da prova deste cargo não foi encontrada no edital. Você pode informar depois; o planejamento será provisório.");

  const banca = l.banca ? { sigla: p.regras.banca?.sigla ?? l.banca, nome: l.banca, mencoes: p.regras.banca?.mencoes ?? 1 } : p.regras.banca;
  return {
    versao: 1,
    metodo: "ia",
    cargoEdital: l.cargoNoEdital,
    cargoPedido: p.cargo,
    dataProva,
    banca,
    disciplinas: l.disciplinas,
    conteudoEncontrado: true,
    avisos,
  };
}
