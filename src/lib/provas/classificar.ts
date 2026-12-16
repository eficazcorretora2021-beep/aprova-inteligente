import { chave } from "@/lib/edital/texto";

export type AssuntoRef = { id: string; disciplinaId: string; nome: string };
export type DisciplinaRef = { id: string; nome: string };
export type Classificacao = { disciplinaId: string | null; assuntoId: string | null; confianca: number };

const PARADAS = new Set(
  "a o as os de da do das dos e em no na nos nas para por com sem sobre entre seus suas sua seu um uma uns umas ao aos que se ou nocoes nocao conceitos conceito basicos basicas basico basica gerais geral emprego uso tipos lei leis".split(" "),
);

/** Termos que costumam aparecer nas questões de alguns assuntos clássicos. */
const SINONIMOS: Record<string, string[]> = {
  crase: ["crase", "acento grave", "a craseado"],
  porcentagem: ["porcentagem", "percentual", "por cento", "desconto", "acrescimo", "aumento de"],
  regra: ["regra de tres", "diretamente proporcional", "inversamente proporcional", "mesmo ritmo", "operarios", "torneiras", "maquinas iguais"],
  concordancia: ["concordancia", "concorda", "flexao do verbo", "plural"],
  regencia: ["regencia", "rege", "preposicao exigida"],
  pontuacao: ["virgula", "ponto e virgula", "pontuacao", "dois pontos", "travessao"],
  interpretacao: ["texto", "autor", "infere se", "depreende se", "de acordo com o texto", "sentido"],
  ortografia: ["grafia", "ortografia", "escrita correta"],
  acentuacao: ["acento", "acentuacao", "acentuada"],
  fracoes: ["fracao", "fracoes", "numerador", "denominador"],
  equacoes: ["equacao", "incognita", "raiz"],
  juros: ["juros", "capital", "montante", "taxa de"],
  seguranca: ["virus", "malware", "phishing", "backup", "firewall", "senha"],
  planilhas: ["excel", "calc", "planilha", "celula"],
  editores: ["word", "writer", "editor de texto"],
  correio: ["e mail", "email", "correio eletronico", "outlook", "anexo"],
};

const radical = (p: string) => p.slice(0, 6);

function termos(texto: string): string[] {
  return chave(texto)
    .split(" ")
    .filter((p) => p.length >= 4 && !PARADAS.has(p))
    .map(radical);
}

/** Casa o título de uma seção da prova com uma disciplina do edital. */
export function casarDisciplina(secao: string | null, disciplinas: DisciplinaRef[]): DisciplinaRef | null {
  if (!secao) return null;
  const ts = new Set(termos(secao));
  if (!ts.size) return null;
  let melhor: { d: DisciplinaRef; s: number } | null = null;
  for (const d of disciplinas) {
    const td = new Set(termos(d.nome));
    if (!td.size) continue;
    const comuns = [...ts].filter((t) => td.has(t)).length;
    const s = comuns / Math.min(ts.size, td.size);
    if (s >= 0.6 && (!melhor || s > melhor.s)) melhor = { d, s };
  }
  return melhor?.d ?? null;
}

/**
 * Classifica uma questão em um assunto por palavras-chave (sem IA).
 * Termos que aparecem em muitos assuntos valem menos. Abaixo do limite,
 * a questão fica sem assunto para o candidato classificar.
 */
export function classificarQuestao(
  texto: string,
  secao: string | null,
  disciplinas: DisciplinaRef[],
  assuntos: AssuntoRef[],
  limite = 0.34,
): Classificacao {
  const disciplina = casarDisciplina(secao, disciplinas);
  const candidatos = disciplina ? assuntos.filter((a) => a.disciplinaId === disciplina.id) : assuntos;
  if (!candidatos.length) return { disciplinaId: disciplina?.id ?? null, assuntoId: null, confianca: 0 };

  const k = ` ${chave(texto)} `;
  const presentes = new Set(termos(texto));
  const freq = new Map<string, number>();
  const termosPorAssunto = candidatos.map((a) => {
    const t = [...new Set(termos(a.nome))];
    t.forEach((x) => freq.set(x, (freq.get(x) ?? 0) + 1));
    return t;
  });

  let melhor = { idx: -1, s: 0 };
  candidatos.forEach((a, i) => {
    const t = termosPorAssunto[i];
    if (!t.length) return;
    let total = 0;
    let achado = 0;
    for (const x of t) {
      const peso = 1 / (freq.get(x) ?? 1);
      total += peso;
      if (presentes.has(x)) achado += peso;
    }
    let s = total ? achado / total : 0;
    const sinonimos = chave(a.nome).split(" ").flatMap((p) => SINONIMOS[p] ?? []);
    if (sinonimos.some((sin) => k.includes(` ${sin} `))) s = Math.max(s, 0.6);
    if (s > melhor.s) melhor = { idx: i, s };
  });

  const confiancaBase = disciplina ? 1 : 0.7; // sem seção, a certeza é menor
  if (melhor.idx === -1 || melhor.s < limite)
    return { disciplinaId: disciplina?.id ?? null, assuntoId: null, confianca: 0 };
  const a = candidatos[melhor.idx];
  return { disciplinaId: a.disciplinaId, assuntoId: a.id, confianca: Math.round(Math.min(1, melhor.s) * confiancaBase * 1000) / 1000 };
}
