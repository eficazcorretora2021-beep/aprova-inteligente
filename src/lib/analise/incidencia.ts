/**
 * Análise estatística de incidência por assunto (cálculo convencional, sem IA).
 *
 * Fatores: frequência histórica (em quantas provas o assunto apareceu,
 * ponderada pela relevância e pela recência da prova), participação nas
 * questões da disciplina, peso da disciplina no edital, proximidade da
 * prova e, quando houver, o desempenho do candidato no assunto.
 * Frequência histórica não é garantia de cobrança futura.
 */

export type Prioridade = "muito_alta" | "alta" | "media" | "baixa";
export type Confianca = "alta" | "media" | "baixa" | "sem_dados";

export type EntradaIncidencia = {
  hoje: string;
  dataProva: string | null;
  disciplinas: { id: string; nome: string; peso: number | null; qtdPrevista: number | null }[];
  assuntos: { id: string; disciplinaId: string; nome: string }[];
  provas: { id: string; ano: number | null; relevancia: number }[];
  questoes: { provaId: string; disciplinaId: string | null; assuntoId: string | null }[];
  /** Percentual de acertos do candidato por assunto (0 a 100), quando houver amostra mínima. */
  desempenho?: Record<string, number>;
};

export type LinhaAssunto = {
  assuntoId: string;
  disciplinaId: string;
  nome: string;
  questoes: number;
  provasComOcorrencia: number;
  frequencia: number; // 0..1 (provas com o assunto / provas analisadas)
  percentualNaDisciplina: number; // 0..100
  percentualGeral: number; // 0..100
  recencia: number; // 0..1, peso das ocorrências recentes
  pesoEdital: number; // 0..1
  pontuacao: number; // 0..1
  prioridade: Prioridade;
  confianca: Confianca;
};

export type LinhaDisciplina = {
  disciplinaId: string;
  nome: string;
  questoes: number;
  percentualGeral: number;
  pesoEdital: number;
};

export type ResultadoIncidencia = {
  totalProvas: number;
  totalQuestoes: number;
  questoesSemAssunto: number;
  confianca: Confianca;
  diasAteProva: number | null;
  disciplinas: LinhaDisciplina[];
  assuntos: LinhaAssunto[];
  avisos: string[];
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

export function diasAte(hoje: string, data: string | null) {
  if (!data) return null;
  return Math.round((Date.parse(`${data}T00:00:00Z`) - Date.parse(`${hoje}T00:00:00Z`)) / 86_400_000);
}

/** Recência: prova do ano corrente vale 1; cada 3 anos de distância reduz o peso. */
export function pesoRecencia(ano: number | null, anoAtual: number) {
  if (!ano) return 0.5;
  return 1 / (1 + Math.max(0, anoAtual - ano) / 3);
}

export function confiancaDaAmostra(totalProvas: number, totalQuestoes: number): Confianca {
  if (totalProvas === 0 || totalQuestoes === 0) return "sem_dados";
  if (totalProvas >= 6 && totalQuestoes >= 150) return "alta";
  if (totalProvas >= 3 && totalQuestoes >= 50) return "media";
  return "baixa";
}

export function classificarPrioridade(pontuacao: number): Prioridade {
  if (pontuacao >= 0.6) return "muito_alta";
  if (pontuacao >= 0.4) return "alta";
  if (pontuacao >= 0.2) return "media";
  return "baixa";
}

export function calcularIncidencia(e: EntradaIncidencia): ResultadoIncidencia {
  const anoAtual = Number(e.hoje.slice(0, 4));
  const provas = new Map(e.provas.map((p) => [p.id, p]));
  const questoes = e.questoes.filter((q) => provas.has(q.provaId));
  const totalProvas = e.provas.length;
  const totalQuestoes = questoes.length;
  const confianca = confiancaDaAmostra(totalProvas, totalQuestoes);
  const dias = diasAte(e.hoje, e.dataProva);

  // Peso de cada disciplina no edital: peso × questões previstas (normalizado 0..1)
  const bruto = new Map(e.disciplinas.map((d) => [d.id, (d.peso ?? 1) * (d.qtdPrevista ?? 1)]));
  const maxBruto = Math.max(1e-9, ...bruto.values());
  const pesoEdital = (id: string) => (bruto.get(id) ?? 0) / maxBruto;

  // Peso de cada prova: relevância (1..5) × recência
  const pesoProva = (id: string) => {
    const p = provas.get(id)!;
    return (p.relevancia / 5) * pesoRecencia(p.ano, anoAtual);
  };
  const somaPesoProvas = e.provas.reduce((s, p) => s + pesoProva(p.id), 0);

  const porDisciplina = new Map<string, number>();
  for (const q of questoes) if (q.disciplinaId) porDisciplina.set(q.disciplinaId, (porDisciplina.get(q.disciplinaId) ?? 0) + 1);

  const linhas: LinhaAssunto[] = e.assuntos.map((a) => {
    const qs = questoes.filter((q) => q.assuntoId === a.id);
    const provasCom = [...new Set(qs.map((q) => q.provaId))];
    const frequencia = totalProvas ? provasCom.length / totalProvas : 0;
    const freqPonderada = somaPesoProvas ? provasCom.reduce((s, id) => s + pesoProva(id), 0) / somaPesoProvas : 0;
    const naDisc = porDisciplina.get(a.disciplinaId) ?? 0;
    const percDisc = naDisc ? qs.length / naDisc : 0;
    const recencia = provasCom.length ? provasCom.reduce((s, id) => s + pesoRecencia(provas.get(id)!.ano, anoAtual), 0) / provasCom.length : 0;
    const pe = pesoEdital(a.disciplinaId);

    // Sem provas: só o edital decide. Com provas: histórico pesa mais.
    let pontuacao = totalQuestoes
      ? 0.45 * freqPonderada + 0.25 * Math.min(1, percDisc * 3) + 0.3 * pe
      : 0.5 * pe;

    // Desempenho individual: assunto fraco sobe, assunto dominado desce um pouco
    const acerto = e.desempenho?.[a.id];
    if (acerto !== undefined) {
      if (acerto < 40) pontuacao += 0.15;
      else if (acerto < 60) pontuacao += 0.08;
      else if (acerto >= 75) pontuacao -= 0.05;
    }

    // Perto da prova (30 dias ou menos): concentra no que mais cai
    if (dias !== null && dias <= 30 && totalQuestoes) {
      pontuacao = qs.length === 0 ? Math.min(pontuacao, 0.19) : pontuacao * 1.1;
    }
    pontuacao = Math.max(0, Math.min(1, pontuacao));

    let conf: Confianca = confianca;
    if (confianca !== "sem_dados" && qs.length < 3 && conf === "alta") conf = "media";

    return {
      assuntoId: a.id,
      disciplinaId: a.disciplinaId,
      nome: a.nome,
      questoes: qs.length,
      provasComOcorrencia: provasCom.length,
      frequencia: r3(frequencia),
      percentualNaDisciplina: r2(percDisc * 100),
      percentualGeral: totalQuestoes ? r2((qs.length / totalQuestoes) * 100) : 0,
      recencia: r3(recencia),
      pesoEdital: r3(pe),
      pontuacao: r3(pontuacao),
      prioridade: classificarPrioridade(pontuacao),
      confianca: conf,
    };
  });

  linhas.sort((a, b) => b.pontuacao - a.pontuacao || b.questoes - a.questoes || a.nome.localeCompare(b.nome));

  const disciplinas: LinhaDisciplina[] = e.disciplinas.map((d) => ({
    disciplinaId: d.id,
    nome: d.nome,
    questoes: porDisciplina.get(d.id) ?? 0,
    percentualGeral: totalQuestoes ? r2(((porDisciplina.get(d.id) ?? 0) / totalQuestoes) * 100) : 0,
    pesoEdital: r3(pesoEdital(d.id)),
  }));

  const semAssunto = questoes.filter((q) => !q.assuntoId).length;
  const avisos: string[] = ["A frequência em provas anteriores indica tendência, não garante que o assunto será cobrado."];
  if (confianca === "sem_dados") avisos.push("Sem questões de provas anteriores: a prioridade considera só o peso das disciplinas no edital.");
  else if (confianca === "baixa") avisos.push("Amostra pequena: use a prioridade como orientação inicial.");
  if (semAssunto) avisos.push(`${semAssunto} questão(ões) ainda não foram ligadas a um assunto e não entram no cálculo por assunto.`);
  if (e.disciplinas.some((d) => d.qtdPrevista === null || d.peso === null))
    avisos.push("Algumas disciplinas estão sem quantidade de questões ou peso; consideramos valor 1.");

  return { totalProvas, totalQuestoes, questoesSemAssunto: semAssunto, confianca, diasAteProva: dias, disciplinas, assuntos: linhas, avisos };
}
