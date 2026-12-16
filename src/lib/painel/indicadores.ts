/**
 * Indicadores do painel principal (cálculo convencional, sem IA).
 * Tudo vem das mesmas tabelas usadas pelo plano, pelas baterias e pelos relatórios.
 */
import { diasEntre } from "@/lib/datas";
import { classificarDominio, percentual, type StatusDominio } from "@/lib/desempenho/dominio";

export type AtividadePainel = { id: string; data: string; tipo: string; status: string; assuntoId: string | null; qtdQuestoes: number; tempoMin: number | null };
export type EntradaPainel = {
  hoje: string;
  dataProva: string | null;
  /** Atividades do plano ativo. */
  atividades: AtividadePainel[];
  /** Todas as respostas nos assuntos do concurso (baterias, diagnóstico e simulados). */
  respostas: { assuntoId: string | null; correta: boolean; tempo: number | null }[];
  /** Assuntos de primeiro nível do edital. */
  assuntos: Map<string, { nome: string; disciplinaId: string }>;
  disciplinas: Map<string, string>;
  desempenho: { assuntoId: string; respondidas: number; acertos: number; sessoes: number }[];
};

export type Painel = {
  diasRestantes: number | null;
  minutosEstudo: number;
  edital: { estudados: number; total: number; percentual: number | null };
  plano: { concluidasAteHoje: number; programadasAteHoje: number; concluidasTotal: number; total: number; percentual: number | null };
  questoes: number;
  acertos: number;
  percentual: number | null;
  porDisciplina: { id: string; nome: string; respondidas: number; acertos: number; percentual: number | null }[];
  porStatus: Record<StatusDominio, number>;
  criticos: { id: string; nome: string; disciplina: string; percentual: number; respondidas: number }[];
  hoje: AtividadePainel[];
  revisoesAtrasadas: AtividadePainel[];
  /** Revisões pendentes até hoje (as de hoje e as atrasadas). */
  revisoesPendentes: number;
  proximas: AtividadePainel[];
};

/** Atividades que contam como "trabalho programado" (descanso não conta). */
const conta = (a: AtividadePainel) => a.tipo !== "descanso";

export function calcularPainel(e: EntradaPainel): Painel {
  const doConcurso = e.respostas.filter((r) => r.assuntoId && e.assuntos.has(r.assuntoId));
  const acertos = doConcurso.filter((r) => r.correta).length;

  // Tempo de estudo estimado: tempo nas questões + tempo sugerido das atividades concluídas sem questões
  const minutosQuestoes = doConcurso.reduce((t, r) => t + (r.tempo ?? 0), 0) / 60;
  const minutosOutras = e.atividades.filter((a) => a.status === "concluida" && a.qtdQuestoes === 0).reduce((t, a) => t + (a.tempoMin ?? 0), 0);

  // Progresso do edital: assuntos com questões respondidas ou estudo concluído
  const estudados = new Set<string>(doConcurso.map((r) => r.assuntoId!));
  for (const a of e.atividades) if (a.status === "concluida" && a.assuntoId && e.assuntos.has(a.assuntoId)) estudados.add(a.assuntoId);

  // Progresso do plano
  const validas = e.atividades.filter(conta);
  const ateHoje = validas.filter((a) => a.data <= e.hoje);
  const concluidasAteHoje = ateHoje.filter((a) => a.status === "concluida").length;

  // Desempenho por disciplina
  const porD = new Map<string, { respondidas: number; acertos: number }>();
  for (const r of doConcurso) {
    const d = e.assuntos.get(r.assuntoId!)!.disciplinaId;
    const g = porD.get(d) ?? { respondidas: 0, acertos: 0 };
    g.respondidas++;
    if (r.correta) g.acertos++;
    porD.set(d, g);
  }
  const porDisciplina = [...e.disciplinas.entries()]
    .map(([id, nome]) => {
      const g = porD.get(id) ?? { respondidas: 0, acertos: 0 };
      return { id, nome, ...g, percentual: percentual(g.acertos, g.respondidas) };
    })
    .sort((a, b) => a.nome.localeCompare(b.nome));

  // Situação de cada assunto e assuntos críticos (amostra mínima: classificarDominio)
  const porStatus: Record<StatusDominio, number> = { nao_iniciado: 0, em_aprendizagem: 0, em_desenvolvimento: 0, necessita_reforco: 0, em_revisao: 0, dominio_consistente: 0 };
  const desemp = new Map(e.desempenho.map((d) => [d.assuntoId, d]));
  const criticos: Painel["criticos"] = [];
  for (const [id, a] of e.assuntos) {
    const d = desemp.get(id);
    const c = classificarDominio({ respondidas: d?.respondidas ?? 0, acertos: d?.acertos ?? 0, sessoes: d?.sessoes ?? 0 });
    porStatus[c.status]++;
    if (c.status === "necessita_reforco" && c.percentual !== null)
      criticos.push({ id, nome: a.nome, disciplina: e.disciplinas.get(a.disciplinaId) ?? "", percentual: c.percentual, respondidas: d!.respondidas });
  }
  criticos.sort((a, b) => a.percentual - b.percentual || a.nome.localeCompare(b.nome));

  const pendente = (a: AtividadePainel) => a.status === "pendente" || a.status === "adiada";
  const revisoes = validas.filter((a) => a.tipo === "revisao" && pendente(a));
  const ordenar = (l: AtividadePainel[]) => [...l].sort((a, b) => a.data.localeCompare(b.data));

  return {
    diasRestantes: e.dataProva ? diasEntre(e.hoje, e.dataProva) : null,
    minutosEstudo: Math.round(minutosQuestoes + minutosOutras),
    edital: { estudados: estudados.size, total: e.assuntos.size, percentual: percentual(estudados.size, e.assuntos.size) },
    plano: {
      concluidasAteHoje,
      programadasAteHoje: ateHoje.length,
      concluidasTotal: validas.filter((a) => a.status === "concluida").length,
      total: validas.length,
      percentual: percentual(concluidasAteHoje, ateHoje.length),
    },
    questoes: doConcurso.length,
    acertos,
    percentual: percentual(acertos, doConcurso.length),
    porDisciplina,
    porStatus,
    criticos: criticos.slice(0, 5),
    hoje: e.atividades.filter((a) => a.data === e.hoje),
    revisoesAtrasadas: ordenar(revisoes.filter((a) => a.data < e.hoje)),
    revisoesPendentes: revisoes.filter((a) => a.data <= e.hoje).length,
    proximas: ordenar(validas.filter((a) => a.data > e.hoje && pendente(a))).slice(0, 5),
  };
}

/** Concurso que o painel mostra quando nenhum foi escolhido: a prova futura mais próxima; sem datas, o mais recente. */
export function concursoPadrao(concursos: { id: string; data_prova: string | null; created_at: string }[], hoje: string): string | null {
  const futuros = concursos.filter((c) => c.data_prova && c.data_prova >= hoje).sort((a, b) => a.data_prova!.localeCompare(b.data_prova!));
  if (futuros.length) return futuros[0].id;
  return [...concursos].sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.id ?? null;
}

export const formatarHoras = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`);
