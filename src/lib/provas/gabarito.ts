import { chave } from "@/lib/edital/texto";

export type Gabarito = Map<number, string>; // número → letra, "C"/"E" ou "ANULADA"
/** Um arquivo de gabarito pode trazer várias provas (cargos, tipos ou cores). */
export type VarianteGabarito = { rotulo: string; respostas: Gabarito };

const RE_RESPOSTA = /^([A-E]|X|\*|ANULAD[AO])$/i;
const RE_PAR = /(?:quest[aã]o\s*)?\b(\d{1,3})\s*[-–.:)]?\s*(?:\b(ANULADA|ANULADO|[A-EX])\b(?!\w)|(\*))/gi;
const norm = (r: string) => (/^(x|\*|anulad[ao])$/i.test(r) ? "ANULADA" : r.toUpperCase());

/** Linha de números seguida de linha de respostas (completadas com zeros em algumas bancas). */
function lerTabela(linhaNumeros: string, linhaRespostas: string): [number, string][] | null {
  const nums = linhaNumeros.split(/\s+/);
  const resps = linhaRespostas.split(/\s+/);
  if (nums.length < 2 || nums.length !== resps.length || !nums.every((x) => /^\d{1,3}$/.test(x))) return null;
  const pares: [number, string][] = [];
  for (let i = 0; i < nums.length; i++) {
    const n = Number(nums[i]);
    if (n === 0 && /^0+$/.test(resps[i])) continue;
    if (n === 0 || !RE_RESPOSTA.test(resps[i])) return null;
    pares.push([n, norm(resps[i])]);
  }
  return pares.length ? pares : null;
}

/**
 * Lê todos os gabaritos de um arquivo, cada um com o texto que o antecede (ex.: "Tipo 1").
 * Formatos: tabela em duas linhas, pares ("1-A", "01 B", "Questão 1: E") e uma coluna por
 * tipo de prova ("1 A C D B"). Quando a numeração recomeça, começa outro gabarito.
 */
export function lerGabaritos(texto: string): VarianteGabarito[] {
  const linhas = texto.split("\n").map((l) => l.trim());
  const variantes: VarianteGabarito[] = [];
  let atual: VarianteGabarito | null = null;
  let titulo: string[] = [];

  const juntar = (pares: [number, string][]) => {
    const validos = pares.filter(([n]) => n >= 1 && n <= 300);
    if (!validos.length) return;
    if (!atual || validos.some(([n]) => atual!.respostas.has(n))) {
      atual = { rotulo: titulo.slice(-4).join(" "), respostas: new Map() };
      variantes.push(atual);
    }
    for (const [n, r] of validos) atual.respostas.set(n, r);
    titulo = [];
  };

  // Uma coluna por tipo de prova: "1 A C D B" em muitas linhas, sempre com a mesma quantidade de letras
  const colunas = linhas.map((l) => l.split(/\s+/)).filter((p) => p.length >= 3 && /^\d{1,3}$/.test(p[0]) && p.slice(1).every((x) => RE_RESPOSTA.test(x)));
  if (colunas.length >= 5 && colunas.every((c) => c.length === colunas[0].length) && new Set(colunas.map((c) => c[0])).size === colunas.length) {
    return colunas[0].slice(1).map((_, i) => ({ rotulo: `Tipo ${i + 1}`, respostas: new Map(colunas.map((c) => [Number(c[0]), norm(c[i + 1])])) }));
  }

  for (let i = 0; i < linhas.length; i++) {
    const linha = linhas[i];
    if (!linha || /^[0\s]+$/.test(linha)) continue;
    const tabela = i + 1 < linhas.length ? lerTabela(linha, linhas[i + 1]) : null;
    if (tabela) {
      juntar(tabela);
      i++;
      continue;
    }
    // Pares só valem quando a linha é formada por eles: "Analista Bancário 1 A" no meio de um título não conta
    const pares = [...linha.matchAll(RE_PAR)].map((m) => [Number(m[1]), norm(m[2] ?? m[3])] as [number, string]);
    const resto = linha.replace(RE_PAR, " ").replace(/[\s|;,.:()–-]/g, "");
    if (pares.length && !resto) juntar(pares);
    else titulo.push(linha);
  }
  return variantes;
}

/** Gabarito de um arquivo que tem um só; vazio quando não há nenhum ou quando há vários (é preciso escolher). */
export function lerGabarito(texto: string): Gabarito {
  const v = lerGabaritos(texto);
  return v.length === 1 ? v[0].respostas : new Map();
}

/** Tipo ou número da prova: "Tipo 1 – Branca" → "1"; "GABARITO 3" → "3". */
function tipoDaProva(texto: string): string | null {
  const m = chave(texto).match(/\b(?:tipo|gabarito|caderno|prova|modelo|versao)(?: de prova| tipo)? 0?([1-9]|[a-e])\b(?! \d)/);
  return m ? m[1] : null;
}

const COMUNS = new Set("de da do das dos e a o em gabarito gabaritos definitivo preliminar oficial prova provas objetiva escrita concurso publico cargo tipo dia nivel questao anulada".split(" "));
const palavras = (t: string) => new Set(chave(t).split(" ").filter((p) => p.length >= 3 && !COMUNS.has(p) && !/^\d{3,}$/.test(p)));

/**
 * Escolhe o gabarito da prova. Só devolve um resultado quando não há dúvida: precisa cobrir
 * quase todas as questões e, havendo vários, bater com o tipo e o cargo escritos no caderno.
 */
export function escolherGabarito(variantes: VarianteGabarito[], prova: { numeros: number[]; capa: string; cargo?: string | null }): Gabarito | null {
  if (!prova.numeros.length) return null;
  const cobrem = variantes.filter((v) => prova.numeros.filter((n) => v.respostas.has(n)).length / prova.numeros.length >= 0.8);
  if (cobrem.length <= 1) return cobrem[0]?.respostas ?? null;
  const iguais = (a: Gabarito, b: Gabarito) => prova.numeros.every((n) => a.get(n) === b.get(n));
  if (cobrem.every((v) => iguais(v.respostas, cobrem[0].respostas))) return cobrem[0].respostas;

  const tipo = tipoDaProva(prova.capa);
  const alvo = palavras(`${prova.cargo ?? ""}`);
  let restam = cobrem;
  if (alvo.size) {
    const pontos = restam.map((v) => {
      const t = palavras(v.rotulo);
      return [...alvo].filter((p) => t.has(p)).length;
    });
    const max = Math.max(...pontos);
    if (max > 0) restam = restam.filter((_, i) => pontos[i] === max);
  }
  const comTipo = restam.filter((v) => tipoDaProva(v.rotulo) !== null);
  if (comTipo.length) {
    if (!tipo) return null;
    restam = comTipo.filter((v) => tipoDaProva(v.rotulo) === tipo);
  }
  return restam.length === 1 ? restam[0].respostas : null;
}

export type ComparacaoGabarito = {
  resposta: string | null;
  status: "preliminar" | "definitivo" | "divergente" | "anulada" | "desconhecido";
  observacao: string | null;
};

/** Combina gabarito preliminar e definitivo de uma questão. O definitivo prevalece. */
export function combinarGabarito(numero: number, preliminar?: Gabarito, definitivo?: Gabarito): ComparacaoGabarito {
  const p = preliminar?.get(numero) ?? null;
  const d = definitivo?.get(numero) ?? null;
  if (d === "ANULADA") return { resposta: null, status: "anulada", observacao: p && p !== "ANULADA" ? `Anulada no definitivo (preliminar: ${p}).` : "Questão anulada." };
  if (d && p && d !== p)
    return { resposta: d, status: "divergente", observacao: p === "ANULADA" ? `Anulada no preliminar; definitivo: ${d}.` : `Gabarito alterado: preliminar ${p}, definitivo ${d}.` };
  if (d) return { resposta: d, status: "definitivo", observacao: null };
  if (p === "ANULADA") return { resposta: null, status: "anulada", observacao: "Anulada no gabarito preliminar." };
  if (p) return { resposta: p, status: "preliminar", observacao: "Apenas gabarito preliminar disponível." };
  return { resposta: null, status: "desconhecido", observacao: null };
}
