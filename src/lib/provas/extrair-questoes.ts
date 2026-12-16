import { chave } from "@/lib/edital/texto";

export type QuestaoExtraida = {
  numero: number;
  enunciado: string;
  alternativas: { letra: string; texto: string }[];
  tipo: "multipla_escolha" | "certo_errado";
  secao: string | null; // título da disciplina na prova, quando houver
};

export type ResultadoExtracao = { questoes: QuestaoExtraida[]; avisos: string[] };

const RE_INICIO = /^(?:quest[aã]o\s*(\d{1,3})\b[\s.:–-]*|(\d{1,3})\s*[.)–-]\s+(?=\S))/i;
// Itens de certo/errado (Cebraspe): "12 Texto da afirmação" sem pontuação após o número
const RE_INICIO_ITEM = /^(\d{1,3})\s+(?=\p{Lu})/u;
const RE_ALTERNATIVA = /^\(?([A-Ea-e])\)\s*(.*)$|^([A-E])\s*[.–-]\s+(.*)$/;

function proporcaoMaiusculas(s: string) {
  const letras = s.match(/\p{L}/gu) ?? [];
  if (letras.length < 4) return 0;
  return letras.filter((l) => l === l.toUpperCase() && l !== l.toLowerCase()).length / letras.length;
}

const IGNORAR_SECAO = ["rascunho", "folha de respostas", "instrucoes", "boa prova", "caderno de questoes", "gabarito"];

function ehSecao(linha: string) {
  const t = linha.trim().replace(/[:.]$/, "");
  if (t.length < 4 || t.length > 80 || /^\d/.test(t) || /^\(?[A-E]\)/.test(t)) return false;
  if (proporcaoMaiusculas(t) < 0.85) return false;
  const k = chave(t);
  if (/^(texto|figura|tabela|quadro|grafico|leia|considere|anexo)\b/.test(k)) return false;
  return !IGNORAR_SECAO.some((i) => k.includes(i));
}

/**
 * Separa a prova em questões numeradas, alternativas (A a E) e seções
 * (disciplinas). Itens sem alternativas são tratados como certo/errado.
 * Só aceita numeração crescente, para não confundir números no meio do
 * texto (ex.: "Lei 8.112") com o início de uma questão.
 */
export function extrairQuestoes(textoBruto: string): ResultadoExtracao {
  const linhas = textoBruto.replace(/\r/g, "").split("\n").map((l) => l.trim());
  const questoes: QuestaoExtraida[] = [];
  let secao: string | null = null;
  let atual: (QuestaoExtraida & { _alt: number }) | null = null;
  let esperado = 1;

  const fechar = () => {
    if (!atual) return;
    const { _alt, ...q } = atual;
    void _alt;
    q.enunciado = q.enunciado.replace(/\s+/g, " ").trim();
    q.alternativas = q.alternativas.map((a) => ({ ...a, texto: a.texto.replace(/\s+/g, " ").trim() }));
    q.tipo = q.alternativas.length >= 2 ? "multipla_escolha" : "certo_errado";
    if (q.tipo === "certo_errado") q.alternativas = [];
    if (q.enunciado.length >= 10) questoes.push(q);
    atual = null;
  };

  // Alternativas na mesma linha: "(A) 4 dias. (B) 6 dias." viram linhas separadas
  const linhasExpandidas = linhas.flatMap((l) => (/^\(?[A-E]\)/.test(l) ? l.split(/\s+(?=\([A-E]\)\s)/) : [l]));

  // Prova com alternativas (A)...(E): itens "12 Texto" sem pontuação não são aceitos como início
  const provaDeAlternativas = linhasExpandidas.filter((l) => RE_ALTERNATIVA.test(l)).length >= 4;

  for (const linha of linhasExpandidas) {
    if (!linha) continue;
    let inicio = linha.match(RE_INICIO);
    if (!inicio) {
      const item = linha.match(RE_INICIO_ITEM);
      // Mais restrito: só o número exatamente esperado
      if (item && Number(item[1]) === esperado && !provaDeAlternativas) inicio = item;
    }
    const numero = inicio ? Number(inicio[1] ?? inicio[2]) : NaN;
    // Aceita o próximo número esperado (ou um salto pequeno, por questão perdida na extração)
    if (inicio && numero >= esperado && numero <= esperado + 3) {
      fechar();
      atual = { numero, enunciado: linha.slice(inicio[0].length), alternativas: [], tipo: "multipla_escolha", secao, _alt: -1 };
      esperado = numero + 1;
      continue;
    }
    // Título de disciplina entre questões (fecha a questão anterior, se ela já estava completa)
    if (ehSecao(linha) && (!atual || atual.alternativas.length >= 2 || (atual.alternativas.length === 0 && atual.enunciado.length > 30))) {
      fechar();
      secao = linha.replace(/[:.]$/, "").trim();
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

  const avisos: string[] = [];
  if (!questoes.length) avisos.push("Não encontramos questões numeradas neste PDF.");
  else {
    const faltando = questoes.at(-1)!.numero - questoes.length;
    if (faltando > 0) avisos.push(`${faltando} questão(ões) não puderam ser separadas automaticamente.`);
  }
  return { questoes, avisos };
}
