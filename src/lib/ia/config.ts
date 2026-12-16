import "server-only";
import { criarGemini } from "./gemini";
import { criarIaSimulada } from "./simulado";
import type { ProvedorIA } from "./tipos";
import { criarGeminiVoz, criarVozSimulada, type ProvedorVoz } from "./voz";

export const MODELO_PADRAO = "gemini-3.5-flash-lite";
/** Voz com duas pessoas; gratuito no plano gratuito do Gemini. */
export const MODELO_VOZ_PADRAO = "gemini-3.8-flash-lite-tts";

/** Máximo de chamadas novas de IA por pessoa a cada 24 h (cache não conta). */
export const LIMITE_IA_DIA = Number(process.env.IA_LIMITE_DIA ?? 40);

const bancoLocal = () => /^(http:\/\/)?(127\.0\.0\.1|localhost)(:\d+)?/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");

/** Provedor configurado; null quando não há chave (o resto do sistema segue funcionando). */
export function obterProvedorIA(): ProvedorIA | null {
  if (process.env.IA_PROVEDOR === "simulado") {
    // Proteção: o simulado só existe para testes com banco local
    if (!bancoLocal()) return null;
    return criarIaSimulada();
  }
  const chave = process.env.GEMINI_API_KEY?.trim();
  if (!chave) return null;
  return criarGemini(chave, process.env.GEMINI_MODEL?.trim() || MODELO_PADRAO);
}

/** Serviço de voz (áudio com duas vozes); usa a mesma chave do Gemini. */
export function obterProvedorVoz(): ProvedorVoz | null {
  if (process.env.IA_PROVEDOR === "simulado") return bancoLocal() ? criarVozSimulada() : null;
  const chave = process.env.GEMINI_API_KEY?.trim();
  if (!chave) return null;
  return criarGeminiVoz(chave, process.env.GEMINI_TTS_MODEL?.trim() || MODELO_VOZ_PADRAO);
}
