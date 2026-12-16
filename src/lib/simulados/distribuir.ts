/**
 * Distribuição das questões de um simulado (cálculo convencional).
 * Usa a quantidade prevista no edital quando todas as disciplinas a informam;
 * senão estima pelo peso (ou em partes iguais) e marca a distribuição como estimada.
 */
export type DisciplinaSimulado = { id: string; nome: string; peso: number | null; prevista: number | null };
export type Distribuicao = { porDisciplina: Map<string, number>; estimada: boolean; total: number };

/** Maiores restos: reparte `total` proporcionalmente a `pesos`, soma exata. */
export function repartir(total: number, pesos: number[]): number[] {
  const soma = pesos.reduce((a, b) => a + b, 0);
  if (total <= 0 || !pesos.length) return pesos.map(() => 0);
  const base = soma > 0 ? pesos : pesos.map(() => 1);
  const s = base.reduce((a, b) => a + b, 0);
  const brutos = base.map((p) => (p / s) * total);
  const inteiros = brutos.map(Math.floor);
  let falta = total - inteiros.reduce((a, b) => a + b, 0);
  const ordem = brutos.map((b, i) => [b - Math.floor(b), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of ordem) {
    if (falta <= 0) break;
    inteiros[i]++;
    falta--;
  }
  return inteiros;
}

export function distribuirSimulado(disciplinas: DisciplinaSimulado[], totalPedido: number | null): Distribuicao {
  const todasPrevistas = disciplinas.length > 0 && disciplinas.every((d) => d.prevista && d.prevista > 0);
  if (todasPrevistas && !totalPedido) {
    const m = new Map(disciplinas.map((d) => [d.id, d.prevista!]));
    return { porDisciplina: m, estimada: false, total: [...m.values()].reduce((a, b) => a + b, 0) };
  }
  const total = Math.max(1, totalPedido ?? 30);
  const pesos = todasPrevistas ? disciplinas.map((d) => d.prevista!) : disciplinas.map((d) => (d.peso && d.peso > 0 ? d.peso : 0));
  const qtd = repartir(total, pesos);
  return { porDisciplina: new Map(disciplinas.map((d, i) => [d.id, qtd[i]])), estimada: !todasPrevistas || totalPedido !== null, total };
}

/** Dentro de cada disciplina, distribui entre os assuntos por prioridade (mais prioritário recebe mais). */
export function distribuirAssuntos(qtd: number, assuntos: { id: string; prioridade: number }[]): Map<string, number> {
  const lista = [...assuntos].sort((a, b) => b.prioridade - a.prioridade || a.id.localeCompare(b.id));
  if (!lista.length || qtd <= 0) return new Map();
  // Cobre o máximo de assuntos diferentes antes de repetir
  const usados = lista.slice(0, Math.min(qtd, lista.length));
  const r = repartir(qtd, usados.map((a) => 0.5 + a.prioridade));
  return new Map(usados.map((a, i) => [a.id, r[i]]));
}

export type RespostaSimulado = { disciplinaId: string; disciplinaNome: string; assuntoId: string | null; assuntoNome: string; correta: boolean; tempo: number | null; respondida: boolean };

export type AnaliseSimulado = {
  total: number; respondidas: number; acertos: number; erros: number; emBranco: number; percentual: number;
  pontuacao: number; pontuacaoMaxima: number; tempoTotal: number; tempoMedio: number | null;
  porDisciplina: { id: string; nome: string; total: number; acertos: number; percentual: number }[];
  porAssunto: { id: string; nome: string; total: number; acertos: number; percentual: number }[];
  pontosFortes: string[]; pontosFracos: string[]; recomendacoes: string[];
};

const pct = (a: number, t: number) => (t ? Math.round((a / t) * 1000) / 10 : 0);

/** Análise individual do simulado (regras, sem IA). Pontuação pondera pelo peso da disciplina quando houver. */
export function analisarSimulado(respostas: RespostaSimulado[], pesos: Map<string, number | null>, tempoTotal: number): AnaliseSimulado {
  const respondidas = respostas.filter((r) => r.respondida);
  const acertos = respostas.filter((r) => r.correta).length;
  const agrupar = <K extends "disciplinaId" | "assuntoId">(k: K, nome: (r: RespostaSimulado) => string) => {
    const m = new Map<string, { id: string; nome: string; total: number; acertos: number }>();
    for (const r of respostas) {
      const id = r[k] ?? "sem";
      const g = m.get(id) ?? { id, nome: nome(r), total: 0, acertos: 0 };
      g.total++;
      if (r.correta) g.acertos++;
      m.set(id, g);
    }
    return [...m.values()].map((g) => ({ ...g, percentual: pct(g.acertos, g.total) })).sort((a, b) => a.percentual - b.percentual || a.nome.localeCompare(b.nome));
  };
  const porDisciplina = agrupar("disciplinaId", (r) => r.disciplinaNome);
  const porAssunto = agrupar("assuntoId", (r) => r.assuntoNome);
  const peso = (id: string) => pesos.get(id) ?? 1;
  const pontuacao = respostas.reduce((t, r) => t + (r.correta ? peso(r.disciplinaId) || 1 : 0), 0);
  const maxima = respostas.reduce((t, r) => t + (peso(r.disciplinaId) || 1), 0);
  const tempos = respondidas.map((r) => r.tempo).filter((t): t is number => t !== null);
  const fracos = porAssunto.filter((a) => a.total >= 2 && a.percentual < 60).map((a) => a.nome);
  const fortes = porDisciplina.filter((d) => d.total >= 3 && d.percentual >= 75).map((d) => d.nome);
  const recomendacoes: string[] = [];
  if (fracos.length) recomendacoes.push(`Reforce estes assuntos (abaixo de 60% neste simulado): ${fracos.slice(0, 6).join(", ")}.`);
  const emBranco = respostas.length - respondidas.length;
  if (emBranco) recomendacoes.push(`${emBranco} questão(ões) ficaram em branco: treine o controle do tempo de prova.`);
  const mediaTempo = tempos.length ? Math.round(tempos.reduce((a, b) => a + b, 0) / tempos.length) : null;
  if (mediaTempo !== null && mediaTempo > 180) recomendacoes.push("Seu tempo médio por questão passou de 3 minutos: pratique baterias com tempo marcado.");
  if (!recomendacoes.length) recomendacoes.push("Bom resultado. Mantenha as revisões e repita o simulado em algumas semanas para comparar.");
  if (respostas.length < 20) recomendacoes.push("Simulado curto: o resultado indica tendências, não um diagnóstico definitivo.");
  return {
    total: respostas.length, respondidas: respondidas.length, acertos, erros: respondidas.length - acertos, emBranco,
    percentual: pct(acertos, respostas.length), pontuacao: Math.round(pontuacao * 100) / 100, pontuacaoMaxima: Math.round(maxima * 100) / 100,
    tempoTotal, tempoMedio: mediaTempo, porDisciplina, porAssunto, pontosFortes: fortes, pontosFracos: fracos, recomendacoes,
  };
}
