import "server-only";
import { criarBrave } from "./brave";
import type { ProvedorBusca } from "./tipos";

/** Provedor de busca configurado por variável de ambiente; null quando não há chave. */
export function obterProvedorBusca(): ProvedorBusca | null {
  const chave = process.env.BRAVE_SEARCH_API_KEY?.trim();
  if (!chave) return null;
  return criarBrave(chave);
}

export const LIMITE_BUSCAS_DIA = Number(process.env.BUSCA_LIMITE_DIA ?? 10);
export const VALIDADE_CACHE_BUSCA_DIAS = 30;
