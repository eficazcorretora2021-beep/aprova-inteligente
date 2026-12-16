/** Escolha das aulas por regras (sem IA): assunto exato, aulas gratuitas e públicas, duração adequada. */
import type { NivelReforco } from "@/lib/desempenho/dominio";
import type { VideoYoutube } from "./tipos";

export const VALIDADE_DADOS_DIAS = 30; // Políticas do YouTube: atualizar ou apagar em até 30 dias
export const MAX_RECOMENDACOES = 3;
const MIN_SEG = 4 * 60;
const MAX_SEG = 90 * 60;

const PARADAS = new Set("a o as os de da do das dos e em no na nos nas um uma para por com sem ao aos à às sobre seu sua que".split(" "));
export const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const termos = (s: string) => normalizar(s).split(/[^a-z0-9]+/).filter((t) => t.length > 2 && !PARADAS.has(t));

/** Consulta objetiva no assunto exato (não um curso genérico da disciplina). */
export function consultaYoutube(disciplina: string, assunto: string, reforco: NivelReforco | null): string {
  const a = assunto.replace(/\s+/g, " ").trim().slice(0, 120);
  const d = disciplina.replace(/\s+/g, " ").trim().slice(0, 60);
  return `${a} ${d} aula para concurso${reforco === "intensivo" ? " do zero" : ""}`;
}

export function nivelDoTitulo(titulo: string): "iniciante" | "avancado" | null {
  const t = normalizar(titulo);
  if (/\b(do zero|iniciantes?|basico|introducao|para leigos|primeiros passos)\b/.test(t)) return "iniciante";
  if (/\b(avancad[oa]|nivel dificil|questoes dificeis)\b/.test(t)) return "avancado";
  return null;
}

export type Candidata = VideoYoutube & { pontuacao: number };

export function escolherAulas(videos: VideoYoutube[], assunto: string, reforco: NivelReforco | null, excluir: Set<string>, max = MAX_RECOMENDACOES): Candidata[] {
  const chaves = termos(assunto);
  return videos
    .filter((v) => v.publico && !v.aoVivo && !excluir.has(v.id))
    .filter((v) => v.duracaoSegundos === null || (v.duracaoSegundos >= MIN_SEG && v.duracaoSegundos <= MAX_SEG))
    .map((v) => {
      const t = new Set(termos(v.titulo));
      const casados = chaves.filter((c) => t.has(c)).length;
      let p = casados * 3;
      if (/concurso/.test(normalizar(`${v.titulo} ${v.canalNome}`))) p += 2;
      if (reforco === "intensivo" && nivelDoTitulo(v.titulo) === "iniciante") p += 2;
      if (nivelDoTitulo(v.titulo) === "avancado" && reforco === "intensivo") p -= 2;
      return { ...v, pontuacao: casados ? p : -1 };
    })
    .filter((v) => v.pontuacao > 0)
    .sort((a, b) => b.pontuacao - a.pontuacao || a.id.localeCompare(b.id))
    .slice(0, max);
}

export function motivoRecomendacao(h: { respondidas: number; acertos: number }, assunto: string, reforco: NivelReforco | null): string {
  if (!h.respondidas) return `Pedido por você para estudar "${assunto}" (ainda sem questões respondidas neste assunto).`;
  const pct = Math.round((h.acertos / h.respondidas) * 100);
  const base = `Você acertou ${h.acertos} de ${h.respondidas} questões (${pct}%) em "${assunto}"`;
  const faixa =
    reforco === "intensivo" ? "reforço intensivo recomendado" : reforco === "complementar" ? "reforço complementar recomendado" : reforco === "acompanhar" ? "reforço específico pode ajudar" : "aula para revisar pontos específicos";
  return `${base}: ${faixa}.${h.respondidas < 10 ? " Atenção: ainda são poucas respostas para uma conclusão firme." : ""}`;
}

export function dadosVencidos(verificadoEm: string | null, agora = new Date()): boolean {
  if (!verificadoEm) return true;
  return agora.getTime() - new Date(verificadoEm).getTime() > VALIDADE_DADOS_DIAS * 86_400_000;
}
