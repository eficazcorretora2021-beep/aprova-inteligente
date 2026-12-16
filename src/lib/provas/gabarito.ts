export type Gabarito = Map<number, string>; // número → letra, "C"/"E" ou "ANULADA"

/**
 * Lê gabaritos nos formatos mais comuns: "1-A", "01 B", "1. C", "1) D",
 * "Questão 1: E", e "X", "*" ou "ANULADA" para questão anulada.
 * Também lê tabelas em duas linhas (números em uma, respostas na seguinte).
 */
export function lerGabarito(texto: string): Gabarito {
  const g: Gabarito = new Map();
  const norm = (r: string) => (/^(x|\*|anulad[ao])$/i.test(r) ? "ANULADA" : r.toUpperCase());

  for (const m of texto.matchAll(/(?:quest[aã]o\s*)?\b(\d{1,3})\s*[-–.:)]?\s*\b(ANULADA|ANULADO|[A-E])\b(?!\w)|\b(\d{1,3})\s*[-–.:)]\s*([X*])/gi)) {
    const n = Number(m[1] ?? m[3]);
    const r = m[2] ?? m[4];
    if (n >= 1 && n <= 300 && !g.has(n)) g.set(n, norm(r));
  }

  // Tabela: linha só de números seguida de linha só de respostas
  const linhas = texto.split("\n").map((l) => l.trim());
  for (let i = 0; i + 1 < linhas.length; i++) {
    const nums = linhas[i].split(/\s+/);
    const resps = linhas[i + 1].split(/\s+/);
    if (nums.length >= 3 && nums.length === resps.length && nums.every((x) => /^\d{1,3}$/.test(x)) && resps.every((x) => /^([A-E]|X|\*)$/i.test(x))) {
      nums.forEach((n, j) => g.set(Number(n), norm(resps[j])));
    }
  }
  return g;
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
