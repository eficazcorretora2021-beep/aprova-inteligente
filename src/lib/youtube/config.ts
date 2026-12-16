import "server-only";
import { criarYoutube } from "./api";
import { criarYoutubeSimulado } from "./simulado";
import type { ProvedorYoutube } from "./tipos";

/** Máximo de pesquisas novas no YouTube por pessoa a cada 24 h (a cota do projeto é de 100 por dia). */
export const LIMITE_YOUTUBE_DIA = Number(process.env.YOUTUBE_LIMITE_DIA ?? 5);

const bancoLocal = () => /^(http:\/\/)?(127\.0\.0\.1|localhost)(:\d+)?/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");

export function obterProvedorYoutube(): ProvedorYoutube | null {
  if (process.env.YOUTUBE_PROVEDOR === "simulado") return bancoLocal() ? criarYoutubeSimulado() : null;
  const chave = process.env.YOUTUBE_API_KEY?.trim();
  return chave ? criarYoutube(chave) : null;
}

export const MENSAGEM_SEM_YOUTUBE = "A pesquisa de aulas no YouTube ainda não está configurada (falta a chave gratuita da API do YouTube).";
