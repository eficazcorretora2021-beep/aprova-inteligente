import "server-only";
import { criarBrave } from "./brave";
import { buscaSimulada, criarBuscaSimulada } from "./simulado";
import { criarTavily } from "./tavily";
import type { ProvedorBusca } from "./tipos";

/**
 * Provedor de busca configurado por variável de ambiente; null quando não há chave.
 * Padrão: Tavily (gratuito, sem cartão). Brave fica como alternativa.
 */
export function obterProvedorBusca(): ProvedorBusca | null {
  if (buscaSimulada()) return criarBuscaSimulada(); // só com banco local
  // Aceita a chave mesmo se vier colada junto com algum texto da página do Tavily
  const bruta = process.env.TAVILY_API_KEY?.trim();
  const tavily = bruta?.match(/tvly-[A-Za-z0-9_-]{10,}/)?.[0] ?? bruta;
  if (tavily) return criarTavily(tavily);
  const brave = process.env.BRAVE_SEARCH_API_KEY?.trim();
  if (brave) return criarBrave(brave);
  return null;
}

export const LIMITE_BUSCAS_DIA = Number(process.env.BUSCA_LIMITE_DIA ?? 15);
