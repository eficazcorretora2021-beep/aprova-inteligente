import { chave } from "@/lib/edital/texto";

export type QuestaoExtraida = {
  numero: number;
  enunciado: string;
  alternativas: { letra: string; texto: string }[];
  tipo: "multipla_escolha" | "certo_errado";
  secao: string | null; // título da disciplina na prova, quando houver
  linha: number; // linha do texto em que a questão começa
};

export type ResultadoExtracao = { questoes: QuestaoExtraida[]; avisos: string[] };

const RE_INICIO = /^(?:quest[aã]o\s*(\d{1,3})\b[\s.:–-]*|(\d{1,3})\s*[.)–-]\s+(?=\S))/i;
// Itens de certo/errado (Cebraspe): "12 Texto da afirmação" sem pontuação após o número
const RE_INICIO_ITEM = /^(\d{1,3})\s+(?=[\p{Lu}“"‘'«(])/u;
// Número sozinho na linha, acima do enunciado (FGV, Cesgranrio)
const RE_INICIO_SOZINHO = /^(\d{1,3})$/;
const RE_ALTERNATIVA = /^\(?([A-Ea-e])\)\s*(.*)$|^([A-E])\s*[.–-]\s+(.*)$/;

function proporcaoMaiusculas(s: string) {
  const letras = s.match(/\p{L}/gu) ?? [];
  if (letras.length < 4) return 0;
  return letras.filter((l) => l === l.toUpperCase() && l !== l.toLowerCase()).length / letras.length;
}

const IGNORAR_SECAO = ["rascunho", "folha de respostas", "instrucoes", "boa prova", "caderno de questoes", "gabarito"];

// Títulos de disciplina escritos em minúsculas ("Língua Portuguesa", "Conhecimentos gerais")
const RE_DISCIPLINA =
  /^(lingua (portuguesa|inglesa|espanhola)|portugues|ingles|matematica( financeira)?|raciocinio logico.{0,30}|(nocoes de )?(informatica|administracao|direito|contabilidade|economia|arquivologia|estatistica|marketing)\b.{0,40}|conhecimentos (gerais|basicos|especificos|bancarios)|atualidades.{0,30}|direito \w+|legislacao.{0,40}|redacao oficial)$/;

function ehSecao(linha: string) {
  const t = linha.trim().replace(/[:.]$/, "");
  if (t.length < 4 || t.length > 80 || /^\d/.test(t) || /^\(?[A-E]\)/.test(t)) return false;
  const k = chave(t);
  if (/^\p{Lu}/u.test(t) && RE_DISCIPLINA.test(k)) return true;
  if (proporcaoMaiusculas(t) < 0.85) return false;
  if (/^(texto|figura|tabela|quadro|grafico|leia|considere|anexo)\b/.test(k)) return false;
  return !IGNORAR_SECAO.some((i) => k.includes(i));
}

/** Linhas do texto, com os cabeçalhos e rodapés repetidos em branco (a posição de cada linha não muda). */
export function linhasDaProva(texto: string): string[] {
  const paginas = texto.replace(/\r/g, "").split("\n\n").map((p) => p.split("\n").map((l) => l.trim()));
  const modelo = (l: string) => l.replace(/\d+/g, "#");
  const conta = new Map<string, number>();
  const bordas = (p: string[]) => p.map((l, i) => ({ l, i })).filter((x) => x.l).filter((_, i, v) => i < 3 || i >= v.length - 2);
  for (const p of paginas) for (const m of new Set(bordas(p).map((x) => modelo(x.l)))) conta.set(m, (conta.get(m) ?? 0) + 1);
  const minimo = Math.max(2, Math.ceil(paginas.length / 3));
  return paginas
    .map((p) => {
      const tirar = new Set(bordas(p).filter((x) => x.l.length >= 6 && !RE_ALTERNATIVA.test(x.l) && conta.get(modelo(x.l))! >= minimo).map((x) => x.i));
      return p.map((l, i) => (tirar.has(i) ? "" : l));
    })
    .flatMap((p, i) => (i ? ["", ...p] : p));
}

/** Cadernos separados (ex.: só conhecimentos específicos) não começam na questão 1. */
function primeiraQuestao(linhas: string[]): number {
  const numeros = linhas.map((l) => l.match(/^(?:quest[aã]o\s*)?(\d{1,3})(?=$|[\s.):–-])/i)?.[1]).filter(Boolean).map(Number);
  const sequencia = (n: number) => {
    let esperado = n;
    for (const x of numeros) if (x === esperado) esperado++;
    return esperado - n;
  };
  const de1 = sequencia(1);
  let melhor = { n: 1, tamanho: de1 * 1.5 };
  for (const n of new Set(numeros)) {
    if (n < 2 || n > 200) continue;
    const t = sequencia(n);
    if (t >= 5 && t > melhor.tamanho) melhor = { n, tamanho: t };
  }
  return melhor.n;
}

/**
 * Separa a prova em questões numeradas, alternativas (A a E) e seções
 * (disciplinas). Itens sem alternativas são tratados como certo/errado.
 * Só aceita numeração crescente, para não confundir números no meio do
 * texto (ex.: "Lei 8.112") com o início de uma questão. `ignorar` tira linhas
 * que não fazem parte das questões (textos de apoio), sem mudar a contagem de linhas.
 */
export function extrairQuestoes(textoBruto: string, ignorar: ReadonlySet<number> = new Set()): ResultadoExtracao {
  const linhas = linhasDaProva(textoBruto);
  const questoes: QuestaoExtraida[] = [];
  let secao: string | null = null;
  let atual: (QuestaoExtraida & { _alt: number }) | null = null;
  let esperado = primeiraQuestao(linhas);

  const fechar = () => {
    if (!atual) return;
    const { _alt, ...q } = atual;
    void _alt;
    q.enunciado = q.enunciado.replace(/\s+/g, " ").trim();
    q.alternativas = q.alternativas.map((a) => ({ ...a, texto: a.texto.replace(/\s+/g, " ").trim() }));
    q.tipo = q.alternativas.length >= 2 ? "multipla_escolha" : "certo_errado";
    if (q.tipo === "certo_errado") q.alternativas = [];
    // Numa prova de alternativas, item sem alternativas é instrução ou questão que não foi lida inteira
    if (q.enunciado.length >= 10 && !(provaDeAlternativas && q.alternativas.length < 2)) questoes.push(q);
    atual = null;
  };

  // Alternativas na mesma linha: "(A) 4 dias. (B) 6 dias." viram linhas separadas
  const linhasExpandidas = linhas.flatMap((l, linha) =>
    (/^\(?[A-E]\)/.test(l) ? l.split(/\s+(?=\([A-E]\)(?:\s|$))/) : [l]).map((texto) => ({ texto: ignorar.has(linha) ? "" : texto, linha })),
  );

  // Prova com alternativas (A)...(E): itens "12 Texto" sem pontuação não são aceitos como início
  const provaDeAlternativas = linhasExpandidas.filter((l) => RE_ALTERNATIVA.test(l.texto)).length >= 4;

  for (const { texto: linha, linha: posicao } of linhasExpandidas) {
    if (!linha || /^(espa[cç]o livre|realiza[cç][aã]o|rascunho)$/i.test(linha)) continue;
    // Depois da última alternativa (ou antes da primeira questão), um número sozinho abre a próxima
    const podeAbrir = !atual || atual.alternativas.length >= 4;
    let inicio = linha.match(RE_INICIO);
    // "1. Você receberá do fiscal…": numa prova de alternativas, lista numerada no meio da questão não abre outra
    if (inicio?.[2] && provaDeAlternativas && atual && !podeAbrir && atual.alternativas.length === 1) inicio = null;
    if (!inicio && provaDeAlternativas && podeAbrir) {
      const so = linha.match(RE_INICIO_SOZINHO);
      if (so && Number(so[1]) === esperado) inicio = so;
    }
    if (!inicio) {
      const item = linha.match(RE_INICIO_ITEM);
      // Mais restrito: só o número exatamente esperado
      if (item && Number(item[1]) === esperado && !provaDeAlternativas) inicio = item;
    }
    // As instruções da capa costumam ser numeradas: se a contagem recomeça e o que veio antes
    // não eram questões de verdade, joga fora e começa de novo
    if (provaDeAlternativas && /^1(?:$|[\s.)–-])/.test(linha) && esperado > 1 && esperado <= 25) {
      const reais = questoes.filter((q) => q.alternativas.length >= 4).length;
      if (reais < (esperado - 1) / 2) {
        atual = null;
        questoes.length = 0;
        esperado = 1;
        inicio ??= linha.match(RE_INICIO_SOZINHO) ?? linha.match(RE_INICIO);
      }
    }
    const numero = inicio ? Number(inicio[1] ?? inicio[2]) : NaN;
    // Aceita o próximo número esperado (ou um salto pequeno, por questão perdida na extração)
    if (inicio && numero >= esperado && numero <= esperado + 3) {
      fechar();
      atual = { numero, enunciado: linha.slice(inicio[0].length), alternativas: [], tipo: "multipla_escolha", secao, linha: posicao, _alt: -1 };
      esperado = numero + 1;
      continue;
    }
    // Título de disciplina entre questões (fecha a questão anterior, se ela já estava completa)
    if (ehSecao(linha) && (!atual || atual.alternativas.length >= 2 || (atual.alternativas.length === 0 && atual.enunciado.length > 30))) {
      fechar();
      // "SEM SOLUÇÃO" logo depois de "Língua Portuguesa" é o título do texto, não outra disciplina
      const recente = secao !== null && questoes.at(-1)?.secao !== secao && RE_DISCIPLINA.test(chave(secao));
      if (!recente || RE_DISCIPLINA.test(chave(linha))) secao = linha.replace(/[:.]$/, "").trim();
      continue;
    }
    if (!atual) continue;
    const alt = linha.match(RE_ALTERNATIVA);
    if (alt) {
      const letra = (alt[1] ?? alt[3]).toUpperCase();
      const esperadaLetra = String.fromCharCode(65 + atual.alternativas.length);
      if (letra === esperadaLetra) {
        atual.alternativas.push({ letra, texto: alt[2] ?? alt[4] ?? "" });
        atual._alt = atual.alternativas.length - 1;
        continue;
      }
    }
    if (atual._alt >= 0) atual.alternativas[atual._alt].texto += ` ${linha}`;
    else atual.enunciado += ` ${linha}`;
  }
  fechar();

  // Se falta a questão seguinte, o texto dela pode ter ficado grudado nesta: não dá para confiar
  const suspeitas = questoes.filter((q, i) => i + 1 < questoes.length && questoes[i + 1].numero !== q.numero + 1);
  const primeira = questoes[0]?.numero ?? 1;
  const ultima = questoes.at(-1)?.numero ?? 0;
  for (const q of suspeitas) questoes.splice(questoes.indexOf(q), 1);

  const avisos: string[] = [];
  if (!questoes.length) avisos.push("Não encontramos questões numeradas neste PDF.");
  else {
    const faltando = ultima - primeira + 1 - questoes.length;
    if (faltando > 0) avisos.push(`${faltando} questão(ões) não puderam ser separadas automaticamente.`);
  }
  return { questoes, avisos };
}
