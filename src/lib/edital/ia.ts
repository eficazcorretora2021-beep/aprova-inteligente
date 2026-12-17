import type { AssuntoLido, DisciplinaLida } from "./conteudo-programatico";
import { capitalizarTitulo, chave, limparItem } from "./texto";

/**
 * Leitura do edital com IA, para o cargo escolhido.
 * A IA só organiza o que está escrito: cada disciplina, assunto, número e data
 * devolvidos são conferidos no texto do edital, e o que não aparece lá é descartado.
 */

export const VERSAO_LEITURA_IA = "2026-12-17.1";

/** Teto de texto enviado (cerca de 100 mil tokens; cabe no plano gratuito). */
const MAX_TEXTO = 380_000;

export const SCHEMA_LEITURA = {
  type: "object",
  properties: {
    cargo_no_edital: { type: "string", description: "Nome do cargo como escrito no edital; vazio se não existir." },
    cargos_encontrados: { type: "array", items: { type: "string" }, description: "Até 40 nomes de cargos do edital." },
    disciplinas: {
      type: "array",
      items: {
        type: "object",
        properties: {
          nome: { type: "string" },
          qtd_questoes: { type: "integer", description: "0 se o edital não informar para este cargo." },
          peso: { type: "number", description: "0 se o edital não informar." },
          assuntos: {
            type: "array",
            items: {
              type: "object",
              properties: { nome: { type: "string" }, subassuntos: { type: "array", items: { type: "string" } } },
              required: ["nome", "subassuntos"],
            },
          },
        },
        required: ["nome", "qtd_questoes", "peso", "assuntos"],
      },
    },
    data_prova: { type: "string", description: "AAAA-MM-DD da prova objetiva deste cargo; vazio se não houver." },
    trecho_data: { type: "string", description: "Trecho exato do edital onde a data aparece; vazio se não houver." },
    banca: { type: "string", description: "Nome da banca organizadora; vazio se não aparecer." },
  },
  required: ["cargo_no_edital", "cargos_encontrados", "disciplinas", "data_prova", "trecho_data", "banca"],
};

export const SISTEMA_LEITURA =
  "Você lê editais de concursos públicos brasileiros e extrai dados para um sistema de estudos. " +
  "Use somente o que está escrito no edital. Nunca invente disciplinas, assuntos, números ou datas. " +
  "Copie os nomes de disciplinas e assuntos com as palavras do próprio edital, sem reescrever.";

export function montarPedidoLeitura(texto: string, cargo: string) {
  const corpo = texto.length > MAX_TEXTO ? texto.slice(0, MAX_TEXTO) : texto;
  return [
    `Cargo escolhido pela pessoa: "${cargo}".`,
    "O nome pode estar escrito de outro jeito no edital (por exemplo, \"Assistente Administrativo\" e \"Assistente em Administração\"). Encontre o cargo do edital que corresponde a ele.",
    "",
    "Extraia, somente para esse cargo:",
    "1. As disciplinas da prova objetiva: as comuns que valem para o cargo (por exemplo, \"para todos os cargos de nível D\") e os conhecimentos específicos do cargo. Quando o conteúdo específico aparece sob o nome do cargo, chame a disciplina de \"Conhecimentos Específicos\".",
    "   Para cada disciplina: nome curto; quantidade de questões e peso para esse cargo, se o edital informar (senão 0); e a lista de assuntos.",
    "   Os assuntos vêm do conteúdo programático da disciplina: cada tópico separado por ponto, ponto e vírgula, numeração ou marcador é um assunto. Se o tópico for \"Tema: a, b, c\", o assunto é \"Tema\" e os subassuntos são a, b e c. Copie o texto do edital; pode cortar um tópico muito longo, mas não troque as palavras.",
    "   Não inclua requisitos do cargo, atribuições, regras de posse, documentos, cronograma, critérios de correção nem textos de outros cargos.",
    "2. A data da prova objetiva desse cargo (AAAA-MM-DD) e o trecho exato do edital onde ela aparece. Se houver datas diferentes por cargo, use a deste cargo. Se não houver, deixe vazio.",
    "3. A banca organizadora, se aparecer.",
    "Se o cargo não existir no edital, deixe cargo_no_edital vazio, disciplinas vazia e liste os cargos encontrados.",
    "",
    "TEXTO DO EDITAL:",
    "<<<",
    corpo,
    ">>>",
  ].join("\n");
}

export type LeituraIA = {
  cargoNoEdital: string | null;
  cargosEncontrados: string[];
  disciplinas: DisciplinaLida[];
  dataProva: { data: string; trecho: string } | null;
  banca: string | null;
  descartados: number;
};

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const palavras = (s: string) => chave(s).split(" ").filter((p) => p.length >= 4);

/** Índice do texto do edital para conferir se um trecho está lá. */
export function indiceDoTexto(texto: string) {
  const k = ` ${chave(texto)} `;
  return { k, palavras: new Set(k.split(" ")) };
}

/** O trecho está no edital? Igual (sem acentos e pontuação) ou com quase todas as palavras presentes. */
export function estaNoTexto(trecho: string, idx: ReturnType<typeof indiceDoTexto>): boolean {
  const c = chave(trecho);
  if (!c) return false;
  if (idx.k.includes(` ${c} `) || idx.k.includes(c)) return true;
  const ps = palavras(trecho);
  if (!ps.length) return false;
  const presentes = ps.filter((p) => idx.palavras.has(p)).length;
  return presentes / ps.length >= 0.9;
}

/** Valida a resposta da IA contra o texto do edital. Devolve null se o formato estiver errado. */
export function validarLeituraIA(bruto: unknown, texto: string): LeituraIA | null {
  if (!bruto || typeof bruto !== "object") return null;
  const d = bruto as Record<string, unknown>;
  if (!Array.isArray(d.disciplinas) || !Array.isArray(d.cargos_encontrados)) return null;
  const idx = indiceDoTexto(texto);
  let descartados = 0;

  const disciplinas: DisciplinaLida[] = [];
  for (const item of d.disciplinas.slice(0, 30)) {
    if (!item || typeof item !== "object") continue;
    const x = item as Record<string, unknown>;
    const nome = capitalizarTitulo(limparItem(str(x.nome))).slice(0, 120);
    if (!nome) continue;
    const assuntos: AssuntoLido[] = [];
    for (const a of Array.isArray(x.assuntos) ? x.assuntos.slice(0, 200) : []) {
      if (!a || typeof a !== "object") continue;
      const an = limparItem(str((a as Record<string, unknown>).nome)).slice(0, 300);
      if (!an) continue;
      if (!estaNoTexto(an, idx)) {
        descartados++;
        continue;
      }
      if (assuntos.some((y) => chave(y.nome) === chave(an))) continue;
      const subs: string[] = [];
      const brutos = (a as Record<string, unknown>).subassuntos;
      for (const s of Array.isArray(brutos) ? brutos.slice(0, 60) : []) {
        const sn = limparItem(str(s)).slice(0, 300);
        if (!sn) continue;
        if (!estaNoTexto(sn, idx)) {
          descartados++;
          continue;
        }
        if (!subs.some((z) => chave(z) === chave(sn))) subs.push(sn);
      }
      assuntos.push({ nome: an, subassuntos: subs });
    }
    if (!assuntos.length) continue;
    const qtd = Number.isInteger(x.qtd_questoes) && (x.qtd_questoes as number) >= 1 && (x.qtd_questoes as number) <= 200 ? (x.qtd_questoes as number) : null;
    const pesoN = typeof x.peso === "number" && x.peso > 0 && x.peso <= 10 ? x.peso : null;
    const existente = disciplinas.find((y) => chave(y.nome) === chave(nome));
    if (existente) {
      for (const a of assuntos) if (!existente.assuntos.some((y) => chave(y.nome) === chave(a.nome))) existente.assuntos.push(a);
      continue;
    }
    disciplinas.push({
      nome,
      // O número precisa aparecer no edital (ex.: "20" ou "05"); senão fica em branco para a pessoa preencher.
      qtdQuestoes: qtd !== null && numeroNoTexto(qtd, idx) ? qtd : null,
      peso: pesoN !== null && numeroNoTexto(pesoN, idx) ? pesoN : null,
      assuntos,
    });
  }

  let dataProva: LeituraIA["dataProva"] = null;
  const data = str(d.data_prova);
  const trecho = str(d.trecho_data).slice(0, 300);
  if (/^\d{4}-\d{2}-\d{2}$/.test(data) && !Number.isNaN(Date.parse(`${data}T12:00:00Z`)) && trecho && estaNoTexto(trecho, idx)) {
    const [a, m, dia] = data.split("-");
    // A data precisa estar escrita no trecho (dd/mm/aaaa, dd/mm, ou por extenso com o dia)
    const ct = chave(trecho);
    const escrita = new RegExp(`\\b0?${Number(dia)} 0?${Number(m)}( ${a}| ${a.slice(2)})?\\b`).test(ct) || new RegExp(`\\b0?${Number(dia)}\\b`).test(ct);
    if (escrita) dataProva = { data, trecho };
  }

  const cargo = str(d.cargo_no_edital).slice(0, 200);
  const banca = str(d.banca).slice(0, 150);
  return {
    cargoNoEdital: cargo && estaNoTexto(cargo, idx) ? cargo : null,
    cargosEncontrados: d.cargos_encontrados.map(str).filter(Boolean).slice(0, 40),
    disciplinas,
    dataProva,
    banca: banca && estaNoTexto(banca, idx) ? banca : null,
    descartados,
  };
}

function numeroNoTexto(n: number, idx: ReturnType<typeof indiceDoTexto>) {
  const s = String(n).replace(".", " ");
  return idx.palavras.has(s) || idx.palavras.has(s.padStart(2, "0"));
}
