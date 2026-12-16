/**
 * Pedidos padronizados à IA: instruções fixas, só o contexto necessário,
 * resposta em JSON com esquema e validação antes de usar ou guardar.
 * Nenhum dado pessoal do candidato é enviado (só o conteúdo de estudo).
 */
export const PROMPT_VERSAO = "2026-12-16.1";

export type Nivel = "iniciante" | "intermediario" | "avancado";
export const nivelDoDominio = (dominio: number): Nivel => (dominio < 0.4 ? "iniciante" : dominio < 0.7 ? "intermediario" : "avancado");

const SISTEMA_BASE =
  "Você é um professor brasileiro experiente em concursos públicos. Escreva em português do Brasil, com linguagem simples e didática. " +
  "Seja correto: se não tiver certeza de um número de lei, artigo ou dado, não o cite. Nunca afirme que uma questão foi aplicada em prova real.";

const limitar = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

// ---------------------------------------------------------------------------
// Geração de questões inéditas
// ---------------------------------------------------------------------------
export type TipoQuestao = "multipla_escolha" | "certo_errado";
export type QuestaoGerada = {
  enunciado: string;
  alternativas: { letra: string; texto: string }[];
  gabarito: string;
  resolucao: string;
  dificuldade: number;
};

export function pedidoQuestoes(e: { disciplina: string; assunto: string; banca: string | null; tipo: TipoQuestao; nivel: Nivel; quantidade: number }) {
  const formato =
    e.tipo === "certo_errado"
      ? 'Cada item é uma afirmação para julgar como CERTO ou ERRADO (estilo Cebraspe). Use "alternativas": [] e "gabarito": "C" ou "E". Equilibre certos e errados.'
      : 'Cada questão tem exatamente 5 alternativas (A a E), só uma correta, e "gabarito" é a letra correta. Varie a letra correta.';
  return {
    sistema: SISTEMA_BASE,
    usuario: [
      `Crie ${e.quantidade} questões INÉDITAS de treino para concurso público.`,
      `Disciplina: ${limitar(e.disciplina, 120)}. Assunto: ${limitar(e.assunto, 200)}.`,
      e.banca ? `Siga o estilo da banca ${limitar(e.banca, 60)}, sem copiar questões reais.` : "Use estilo comum de bancas brasileiras, sem copiar questões reais.",
      `Nível do candidato: ${e.nivel}. Misture dificuldades de 1 (fácil) a 5 (difícil) adequadas a esse nível.`,
      formato,
      'Em "resolucao", explique em até 4 frases por que o gabarito está certo.',
      "Fique estritamente no assunto pedido.",
    ].join("\n"),
    schema: {
      type: "object",
      properties: {
        questoes: {
          type: "array",
          items: {
            type: "object",
            properties: {
              enunciado: { type: "string" },
              alternativas: { type: "array", items: { type: "object", properties: { letra: { type: "string" }, texto: { type: "string" } }, required: ["letra", "texto"] } },
              gabarito: { type: "string" },
              resolucao: { type: "string" },
              dificuldade: { type: "integer" },
            },
            required: ["enunciado", "alternativas", "gabarito", "resolucao", "dificuldade"],
          },
        },
      },
      required: ["questoes"],
    },
  };
}

/** Descarta questões mal formadas (não chegam ao candidato). */
export function validarQuestoes(dados: unknown, tipo: TipoQuestao): QuestaoGerada[] {
  const lista = (dados as { questoes?: unknown[] })?.questoes;
  if (!Array.isArray(lista)) return [];
  const saida: QuestaoGerada[] = [];
  const vistos = new Set<string>();
  for (const bruto of lista) {
    const q = bruto as Partial<QuestaoGerada>;
    const enunciado = typeof q.enunciado === "string" ? q.enunciado.trim() : "";
    const gabarito = typeof q.gabarito === "string" ? q.gabarito.trim().toUpperCase() : "";
    const resolucao = typeof q.resolucao === "string" ? q.resolucao.trim() : "";
    if (enunciado.length < 20 || enunciado.length > 3000 || !resolucao || vistos.has(enunciado.toLowerCase())) continue;
    const dificuldade = Number.isInteger(q.dificuldade) ? Math.min(5, Math.max(1, q.dificuldade!)) : 3;
    if (tipo === "certo_errado") {
      if (gabarito !== "C" && gabarito !== "E") continue;
      saida.push({ enunciado, alternativas: [], gabarito, resolucao, dificuldade });
    } else {
      const alts = Array.isArray(q.alternativas) ? q.alternativas : [];
      const letras = alts.map((a) => String(a?.letra ?? "").trim().toUpperCase());
      const textos = alts.map((a) => String(a?.texto ?? "").trim());
      const ok =
        alts.length === 5 &&
        letras.join("") === "ABCDE" &&
        textos.every((t) => t.length > 0 && t.length <= 600) &&
        new Set(textos.map((t) => t.toLowerCase())).size === 5 &&
        letras.includes(gabarito);
      if (!ok) continue;
      saida.push({ enunciado, alternativas: letras.map((l, i) => ({ letra: l, texto: textos[i] })), gabarito, resolucao, dificuldade });
    }
    vistos.add(enunciado.toLowerCase());
  }
  return saida;
}

// ---------------------------------------------------------------------------
// Professor: explicação de um erro
// ---------------------------------------------------------------------------
export const TIPOS_ERRO = ["conceito", "interpretacao", "calculo", "atencao", "pegadinha", "memorizacao"] as const;
export type TipoErro = (typeof TIPOS_ERRO)[number];
export const ROTULO_TIPO_ERRO: Record<TipoErro, string> = {
  conceito: "Conceito não compreendido",
  interpretacao: "Interpretação do enunciado",
  calculo: "Erro de cálculo",
  atencao: "Falta de atenção",
  pegadinha: "Pegadinha da banca",
  memorizacao: "Regra ou detalhe não memorizado",
};
export type ExplicacaoErro = {
  tipo_erro: TipoErro;
  explicacao_simples: string;
  exemplo: string;
  passo_a_passo: string[];
  por_que_errada: string;
  por_que_correta: string;
};

export function pedidoExplicacaoErro(e: {
  disciplina: string; assunto: string; enunciado: string; alternativas: { letra: string; texto: string }[]; gabarito: string; resposta: string; nivel: Nivel;
}) {
  const alts = e.alternativas.length ? e.alternativas.map((a) => `(${a.letra}) ${limitar(a.texto, 400)}`).join("\n") : "Julgar como C (certo) ou E (errado).";
  return {
    sistema: SISTEMA_BASE,
    usuario: [
      `O candidato (nível ${e.nivel}) errou esta questão de ${limitar(e.disciplina, 120)}, assunto ${limitar(e.assunto, 200)}.`,
      `Enunciado:\n${limitar(e.enunciado, 2500)}`,
      `Alternativas:\n${alts}`,
      `Gabarito: ${e.gabarito}. Resposta do candidato: ${e.resposta}.`,
      `Classifique o erro em "tipo_erro" (${TIPOS_ERRO.join(", ")}).`,
      "Explique o conteúdo de forma simples, dê um exemplo prático, mostre o passo a passo da resolução, diga por que a resposta escolhida está errada e por que o gabarito está certo.",
      e.nivel === "iniciante" ? "O candidato é iniciante: evite termos técnicos e explique como para quem nunca viu o assunto." : "",
    ].filter(Boolean).join("\n"),
    schema: {
      type: "object",
      properties: {
        tipo_erro: { type: "string", enum: [...TIPOS_ERRO] },
        explicacao_simples: { type: "string" },
        exemplo: { type: "string" },
        passo_a_passo: { type: "array", items: { type: "string" } },
        por_que_errada: { type: "string" },
        por_que_correta: { type: "string" },
      },
      required: ["tipo_erro", "explicacao_simples", "exemplo", "passo_a_passo", "por_que_errada", "por_que_correta"],
    },
  };
}

const texto = (v: unknown, max = 4000) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const lista = (v: unknown, maxItens = 10) =>
  Array.isArray(v) ? v.map((x) => texto(x, 1500)).filter((x): x is string => Boolean(x)).slice(0, maxItens) : [];

export function validarExplicacaoErro(d: unknown): ExplicacaoErro | null {
  const o = d as Record<string, unknown>;
  const tipo = TIPOS_ERRO.includes(o?.tipo_erro as TipoErro) ? (o.tipo_erro as TipoErro) : null;
  const r = {
    explicacao_simples: texto(o?.explicacao_simples),
    exemplo: texto(o?.exemplo),
    por_que_errada: texto(o?.por_que_errada),
    por_que_correta: texto(o?.por_que_correta),
  };
  if (!tipo || Object.values(r).some((v) => !v)) return null;
  return { tipo_erro: tipo, ...(r as Record<keyof typeof r, string>), passo_a_passo: lista(o.passo_a_passo) };
}

// ---------------------------------------------------------------------------
// Material: explicação do assunto e aula de recuperação
// ---------------------------------------------------------------------------
export type Material = {
  titulo: string;
  explicacao: string;
  exemplos: { situacao: string; resolucao: string }[];
  resumo: string[];
  erros_comuns: string[];
  dicas_prova: string[];
};

const schemaMaterial = {
  type: "object",
  properties: {
    titulo: { type: "string" },
    explicacao: { type: "string" },
    exemplos: { type: "array", items: { type: "object", properties: { situacao: { type: "string" }, resolucao: { type: "string" } }, required: ["situacao", "resolucao"] } },
    resumo: { type: "array", items: { type: "string" } },
    erros_comuns: { type: "array", items: { type: "string" } },
    dicas_prova: { type: "array", items: { type: "string" } },
  },
  required: ["titulo", "explicacao", "exemplos", "resumo", "erros_comuns", "dicas_prova"],
};

export function pedidoExplicacaoAssunto(e: { disciplina: string; assunto: string; banca: string | null; nivel: Nivel }) {
  return {
    sistema: SISTEMA_BASE,
    usuario: [
      `Prepare uma explicação curta para estudar antes de resolver 10 questões.`,
      `Disciplina: ${limitar(e.disciplina, 120)}. Assunto: ${limitar(e.assunto, 200)}.${e.banca ? ` Banca: ${limitar(e.banca, 60)}.` : ""}`,
      `Nível do candidato: ${e.nivel}. Leitura de no máximo 15 minutos.`,
      "Inclua: explicação clara, 2 ou 3 exemplos resolvidos, resumo em tópicos, erros comuns e dicas para a prova.",
    ].join("\n"),
    schema: schemaMaterial,
  };
}

export function pedidoRecuperacao(e: { disciplina: string; assunto: string; nivel: Nivel; erros: { enunciado: string; resposta: string; gabarito: string }[] }) {
  return {
    sistema: SISTEMA_BASE,
    usuario: [
      `O candidato (nível ${e.nivel}) teve dificuldade em ${limitar(e.disciplina, 120)}, assunto ${limitar(e.assunto, 200)}.`,
      "Estas são as questões que ele errou (com a resposta dele e o gabarito):",
      ...e.erros.slice(0, 6).map((x, i) => `${i + 1}. ${limitar(x.enunciado, 500)} | Respondeu ${x.resposta}; gabarito ${x.gabarito}.`),
      "Monte uma aula de recuperação focada exatamente nesses erros: explicação mais simples que a de um livro, exemplos resolvidos passo a passo, resumo em tópicos, os erros que ele cometeu como 'erros comuns' e dicas para a prova.",
    ].join("\n"),
    schema: schemaMaterial,
  };
}

export function validarMaterial(d: unknown): Material | null {
  const o = d as Record<string, unknown>;
  const titulo = texto(o?.titulo, 200);
  const explicacao = texto(o?.explicacao, 8000);
  const exemplos = Array.isArray(o?.exemplos)
    ? (o.exemplos as Record<string, unknown>[])
        .map((x) => ({ situacao: texto(x?.situacao, 1500), resolucao: texto(x?.resolucao, 2500) }))
        .filter((x): x is { situacao: string; resolucao: string } => Boolean(x.situacao && x.resolucao))
        .slice(0, 5)
    : [];
  const resumo = lista(o?.resumo, 12);
  if (!titulo || !explicacao || !resumo.length) return null;
  return { titulo, explicacao, exemplos, resumo, erros_comuns: lista(o?.erros_comuns), dicas_prova: lista(o?.dicas_prova) };
}
