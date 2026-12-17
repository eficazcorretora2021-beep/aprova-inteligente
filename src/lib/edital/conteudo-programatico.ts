import { capitalizarTitulo, chave, limparItem } from "./texto";

export type AssuntoLido = { nome: string; subassuntos: string[] };
export type DisciplinaLida = {
  nome: string;
  qtdQuestoes: number | null;
  peso: number | null;
  assuntos: AssuntoLido[];
};
export type ResultadoConteudo = { encontrado: boolean; disciplinas: DisciplinaLida[]; avisos: string[] };

const RE_TITULO_SECAO = /conte[uú]dos?\s+program[aá]tic[oa]s?/i;
const RE_ANEXO = /^ANEXO\s+[IVXLC\d]+\b/;
const MAX_ITEM = 300;

const AGRUPADORES = [
  "conhecimentos basicos", "conhecimentos gerais", "conhecimentos especificos", "conhecimentos complementares",
  "nivel superior", "nivel medio", "nivel fundamental", "nivel tecnico", "para todos os cargos",
  "comum a todos os cargos", "conteudo programatico", "conteudos programaticos", "provas objetivas",
];

function proporcaoMaiusculas(s: string) {
  const letras = s.match(/\p{L}/gu) ?? [];
  if (letras.length < 3) return 0;
  return letras.filter((l) => l === l.toUpperCase() && l !== l.toLowerCase()).length / letras.length;
}

function ehTitulo(linha: string) {
  const t = linha.trim().replace(/:$/, "");
  return t.length >= 3 && t.length <= 90 && proporcaoMaiusculas(t) >= 0.85 && !/^\d/.test(t);
}

function ehAgrupador(nome: string) {
  const k = chave(nome);
  return AGRUPADORES.some((a) => k === a || k.startsWith(`${a} `)) || /^cargo\b/.test(k) || /^anexo\b/.test(k);
}

/** Localiza o trecho do conteúdo programático (até o próximo anexo). */
export function localizarSecao(texto: string): string | null {
  const linhas = texto.split("\n");
  let melhor: string | null = null;
  for (let i = 0; i < linhas.length; i++) {
    const linha = linhas[i].trim();
    if (!RE_TITULO_SECAO.test(linha) || linha.length > 120 || proporcaoMaiusculas(linha) < 0.6) continue;
    // "Anexo II - CONTEÚDO PROGRAMÁTICO..." é a lista de anexos no começo do edital, não a seção
    if (/^anexo\s+[ivxlc\d]+\s*[-–:]/i.test(linha)) continue;
    const resto: string[] = [];
    for (let j = i + 1; j < linhas.length; j++) {
      if (RE_ANEXO.test(linhas[j].trim()) && resto.join("").length > 80) break;
      resto.push(linhas[j]);
    }
    const secao = resto.join("\n").trim();
    if (!melhor || secao.length > melhor.length) melhor = secao;
  }
  return melhor;
}

/** Divide o texto da seção em blocos (título da disciplina + conteúdo). */
function blocosDeDisciplinas(secao: string): { titulo: string; corpo: string }[] {
  const blocos: { titulo: string; corpo: string }[] = [];
  let atual: { titulo: string; corpo: string } | null = null;
  for (const bruta of secao.split("\n")) {
    const linha = bruta.trim();
    if (!linha) continue;
    // "LÍNGUA PORTUGUESA: 1. Compreensão..." (título e conteúdo na mesma linha)
    const inline = linha.match(/^([^:]{3,90}):\s*(.+)$/);
    if (inline && proporcaoMaiusculas(inline[1]) >= 0.85 && !/^\d/.test(inline[1])) {
      atual = { titulo: inline[1].trim(), corpo: inline[2] };
      blocos.push(atual);
    } else if (ehTitulo(linha)) {
      atual = { titulo: linha.replace(/:$/, "").trim(), corpo: "" };
      blocos.push(atual);
    } else if (atual) {
      atual.corpo += ` ${linha}`;
    }
  }
  return blocos.filter((b) => b.corpo.trim().length > 0 && !ehAgrupador(b.titulo));
}

const RE_NUMERO = /(^|[.;:]\s*|\s{2,}|^\s*)(\d{1,2}(?:\.\d{1,2}){0,3})[.)\-–]?\s+(?=\p{Lu})/gu;

/** Separa os itens de uma disciplina em assuntos e subassuntos. */
export function separarAssuntos(corpo: string): AssuntoLido[] {
  const texto = corpo.replace(/\s+/g, " ").trim();
  const marcas = [...texto.matchAll(RE_NUMERO)].map((m) => ({
    pos: m.index! + m[1].length,
    fimMarca: m.index! + m[0].length,
    nivel: m[2].split(".").length,
  }));

  const assuntos: AssuntoLido[] = [];
  const adicionar = (nome: string, nivel: number) => {
    const item = limparItem(nome);
    if (!item || item.length > MAX_ITEM) return;
    if (nivel > 1 && assuntos.length) {
      const ultimo = assuntos[assuntos.length - 1];
      if (!ultimo.subassuntos.some((s) => chave(s) === chave(item))) ultimo.subassuntos.push(item);
    } else if (!assuntos.some((a) => chave(a.nome) === chave(item))) {
      assuntos.push({ nome: item, subassuntos: [] });
    }
  };

  if (marcas.length >= 2) {
    marcas.forEach((m, i) => {
      const fim = i + 1 < marcas.length ? marcas[i + 1].pos : texto.length;
      adicionar(texto.slice(m.fimMarca, fim), m.nivel);
    });
    return assuntos;
  }

  let partes = texto.split(/;\s*/);
  if (partes.length < 2) partes = texto.split(/\.\s+(?=\p{Lu})/u);
  partes.forEach((p) => adicionar(p, 1));
  return assuntos;
}

/** Procura no quadro de provas a quantidade de questões e o peso de cada disciplina. */
function quadroDeProvas(texto: string, secao: string | null, nome: string) {
  const alvo = chave(nome);
  if (alvo.length < 4) return { qtdQuestoes: null, peso: null };
  for (const linha of texto.split("\n")) {
    if (linha.length > 140 || (secao && secao.includes(linha))) continue;
    const k = chave(linha);
    const pos = k.indexOf(alvo);
    if (pos === -1) continue;
    const numeros = (k.slice(pos + alvo.length).match(/\b\d{1,3}\b/g) ?? []).map(Number);
    const qtd = numeros.find((n) => n >= 1 && n <= 150);
    if (qtd === undefined) continue;
    const resto = numeros.slice(numeros.indexOf(qtd) + 1);
    const peso = resto.length && resto[0] >= 1 && resto[0] <= 10 ? resto[0] : null;
    return { qtdQuestoes: qtd, peso };
  }
  return { qtdQuestoes: null, peso: null };
}

export function extrairConteudoProgramatico(texto: string): ResultadoConteudo {
  const avisos: string[] = [];
  const secao = localizarSecao(texto);
  if (!secao) {
    return {
      encontrado: false,
      disciplinas: [],
      avisos: ["Não encontramos a seção de conteúdo programático no edital. Cadastre as disciplinas manualmente."],
    };
  }

  const vistas = new Set<string>();
  const disciplinas: DisciplinaLida[] = [];
  for (const bloco of blocosDeDisciplinas(secao)) {
    const nome = capitalizarTitulo(limparItem(bloco.titulo));
    const k = chave(nome);
    const assuntos = separarAssuntos(bloco.corpo);
    if (!assuntos.length) continue;
    if (vistas.has(k)) {
      // Mesma disciplina repetida (ex.: dois cargos): junta os assuntos
      const existente = disciplinas.find((d) => chave(d.nome) === k)!;
      for (const a of assuntos)
        if (!existente.assuntos.some((x) => chave(x.nome) === chave(a.nome))) existente.assuntos.push(a);
      continue;
    }
    // Só conta como vista quando entrou na lista; assim o "find" acima sempre encontra.
    vistas.add(k);
    disciplinas.push({ nome, assuntos, ...quadroDeProvas(texto, secao, bloco.titulo) });
  }

  if (!disciplinas.length) avisos.push("Encontramos a seção de conteúdo programático, mas não conseguimos separar as disciplinas. Revise manualmente.");
  if (disciplinas.some((d) => d.qtdQuestoes === null))
    avisos.push("A quantidade de questões de algumas disciplinas não foi encontrada no edital. Preencha se souber.");
  avisos.push("Esta leitura é automática. Confira as disciplinas e os assuntos com o edital antes de salvar.");
  return { encontrado: true, disciplinas, avisos };
}
