/**
 * Pedidos do reforço: mapa mental e roteiro do áudio (professor e aluno).
 * Usam os erros reais do candidato (só o conteúdo das questões, sem dados pessoais).
 */
import type { Nivel } from "./prompts";
import type { Fala } from "./voz";

const SISTEMA =
  "Você é um professor brasileiro experiente em concursos públicos. Escreva em português do Brasil, com linguagem simples. " +
  "Seja correto: se não tiver certeza de um número de lei, artigo ou dado, não o cite.";
const limitar = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);
const texto = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export type ErroReal = { enunciado: string; resposta: string; gabarito: string; tipoErro: string | null };

const listaErros = (erros: ErroReal[]) =>
  erros.length
    ? ["Erros reais do candidato neste assunto:", ...erros.slice(0, 8).map((e, i) => `${i + 1}. ${limitar(e.enunciado, 400)} | Marcou ${e.resposta}; gabarito ${e.gabarito}${e.tipoErro ? `; tipo de erro: ${e.tipoErro}` : ""}.`)].join("\n")
    : "O candidato ainda não tem erros registrados neste assunto: faça um material introdutório.";

// ---------------------------------------------------------------------------
// Mapa mental
// ---------------------------------------------------------------------------
export const TIPOS_RAMO = ["conceito", "regra", "excecao", "exemplo", "erro_comum", "dica"] as const;
export type TipoRamo = (typeof TIPOS_RAMO)[number];
export type MapaMental = {
  titulo: string;
  conceito_central: string;
  ramos: { titulo: string; tipo: TipoRamo; itens: string[] }[];
  relacoes: { de: string; para: string; descricao: string }[];
};

export function pedidoMapaMental(e: { disciplina: string; assunto: string; nivel: Nivel; erros: ErroReal[] }) {
  return {
    sistema: SISTEMA,
    usuario: [
      `Monte um mapa mental de ${limitar(e.disciplina, 120)}, assunto ${limitar(e.assunto, 200)}, para um candidato de nível ${e.nivel}.`,
      listaErros(e.erros),
      "Regras: um conceito central; de 4 a 7 ramos; cada ramo com tipo (conceito, regra, excecao, exemplo, erro_comum ou dica) e de 1 a 5 itens curtos (até 15 palavras).",
      "Inclua pelo menos um ramo de regras, um de exceções (se houver), um de exemplos e um de erros comuns baseado nos erros acima.",
      'Em "relacoes", ligue até 4 pares de ramos pelo título, explicando a relação em poucas palavras.',
    ].join("\n"),
    schema: {
      type: "object",
      properties: {
        titulo: { type: "string" },
        conceito_central: { type: "string" },
        ramos: {
          type: "array",
          items: {
            type: "object",
            properties: { titulo: { type: "string" }, tipo: { type: "string", enum: [...TIPOS_RAMO] }, itens: { type: "array", items: { type: "string" } } },
            required: ["titulo", "tipo", "itens"],
          },
        },
        relacoes: {
          type: "array",
          items: { type: "object", properties: { de: { type: "string" }, para: { type: "string" }, descricao: { type: "string" } }, required: ["de", "para", "descricao"] },
        },
      },
      required: ["titulo", "conceito_central", "ramos", "relacoes"],
    },
  };
}

export function validarMapaMental(d: unknown): MapaMental | null {
  const o = d as Record<string, unknown>;
  const titulo = texto(o?.titulo, 150);
  const central = texto(o?.conceito_central, 300);
  const ramos = Array.isArray(o?.ramos)
    ? (o.ramos as Record<string, unknown>[])
        .map((r) => ({
          titulo: texto(r?.titulo, 100),
          tipo: TIPOS_RAMO.includes(r?.tipo as TipoRamo) ? (r.tipo as TipoRamo) : "conceito",
          itens: Array.isArray(r?.itens) ? (r.itens as unknown[]).map((x) => texto(x, 200)).filter((x): x is string => Boolean(x)).slice(0, 6) : [],
        }))
        .filter((r): r is { titulo: string; tipo: TipoRamo; itens: string[] } => Boolean(r.titulo) && r.itens.length > 0)
        .slice(0, 8)
    : [];
  if (!titulo || !central || ramos.length < 2) return null;
  const nomes = new Set(ramos.map((r) => r.titulo));
  const relacoes = Array.isArray(o.relacoes)
    ? (o.relacoes as Record<string, unknown>[])
        .map((r) => ({ de: texto(r?.de, 100), para: texto(r?.para, 100), descricao: texto(r?.descricao, 200) }))
        .filter((r): r is { de: string; para: string; descricao: string } => Boolean(r.de && r.para && r.descricao) && nomes.has(r.de!) && nomes.has(r.para!))
        .slice(0, 6)
    : [];
  return { titulo, conceito_central: central, ramos, relacoes };
}

// ---------------------------------------------------------------------------
// Roteiro do áudio (diálogo professor e aluno)
// ---------------------------------------------------------------------------
export type Roteiro = { titulo: string; falas: Fala[] };
export const MAX_CARACTERES_ROTEIRO = 3800; // cerca de 3 a 4 minutos de áudio

export function pedidoRoteiroAudio(e: { disciplina: string; assunto: string; nivel: Nivel; erros: ErroReal[] }) {
  return {
    sistema: SISTEMA,
    usuario: [
      `Escreva o roteiro de um áudio educativo de 3 minutos sobre ${limitar(e.disciplina, 120)}, assunto ${limitar(e.assunto, 200)}, nível ${e.nivel}.`,
      "É um diálogo natural entre PROFESSOR e ALUNO, com: introdução, explicação, exemplos, perguntas do aluno, respostas do professor, recapitulação e dicas para a prova.",
      listaErros(e.erros),
      "O aluno deve trazer as dúvidas que levaram a esses erros. Frases curtas, fáceis de ouvir. No máximo 450 palavras no total.",
      'Cada fala tem "quem" ("professor" ou "aluno") e "texto". Escreva números e símbolos como se fala (por exemplo, "vinte por cento").',
    ].join("\n"),
    schema: {
      type: "object",
      properties: {
        titulo: { type: "string" },
        falas: {
          type: "array",
          items: { type: "object", properties: { quem: { type: "string", enum: ["professor", "aluno"] }, texto: { type: "string" } }, required: ["quem", "texto"] },
        },
      },
      required: ["titulo", "falas"],
    },
  };
}

export function validarRoteiro(d: unknown): Roteiro | null {
  const o = d as Record<string, unknown>;
  const titulo = texto(o?.titulo, 150);
  const falas: Fala[] = [];
  let total = 0;
  for (const f of Array.isArray(o?.falas) ? (o.falas as Record<string, unknown>[]) : []) {
    const quem = f?.quem === "professor" || f?.quem === "aluno" ? f.quem : null;
    const t = texto(f?.texto, 600);
    if (!quem || !t) continue;
    if (total + t.length > MAX_CARACTERES_ROTEIRO) break;
    total += t.length;
    falas.push({ quem, texto: t });
  }
  if (!titulo || falas.length < 4 || !falas.some((f) => f.quem === "professor") || !falas.some((f) => f.quem === "aluno")) return null;
  return { titulo, falas };
}
