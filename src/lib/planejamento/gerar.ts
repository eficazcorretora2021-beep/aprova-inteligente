/**
 * Algoritmo de planejamento (cálculo convencional, sem IA).
 *
 * Regras do comando mestre garantidas aqui (e repetidas no banco como última barreira):
 * - Todo assunto programado para estudo tem bateria de exatamente 10 questões.
 * - Com pouco tempo, reduz-se a QUANTIDADE de assuntos do dia, nunca a bateria.
 * - Planejamento regressivo: as fases mudam conforme os dias que faltam para a prova.
 * - Os dois dias imediatamente anteriores à prova têm só revisão leve, organização e descanso.
 * - Nenhuma revisão depois da prova; nenhuma carga impossível; nunca promete aprovação.
 */
import { diasEntre } from "@/lib/datas";

export const QUESTOES_POR_ASSUNTO = 10;
/** Questões da revisão rápida (mini-bateria de revisão espaçada). */
export const TAMANHO_REVISAO = 5;

export type Fase = "base" | "aprofundamento" | "intensiva" | "reta_final" | "revisao_leve" | "vespera";

export type ConfigPlano = {
  /** Explicação/aula curta (15 min) + 10 questões (3 min cada). */
  minutosEstudo: number;
  minutosRevisao: number;
  minutosRevisaoLeve: number;
  intervalosRevisao: number[];
  /** Fração máxima do dia ocupada por revisões. */
  fracaoMaxRevisao: number;
  /** Horizonte do plano provisório quando a data da prova não está definida. */
  horizonteProvisorioDias: number;
  /** Dias mínimos entre baterias de um assunto fraco (reforço). */
  intervaloReforcoDias: number;
  /** Dias mínimos entre baterias de prática de um assunto já estudado. */
  intervaloPraticaDias: number;
  /** Abaixo deste domínio estimado (0..1) o assunto recebe bateria de reforço. */
  limiteReforco: number;
};

export const CONFIG_PADRAO: ConfigPlano = {
  minutosEstudo: 45,
  minutosRevisao: 10,
  minutosRevisaoLeve: 30,
  intervalosRevisao: [1, 7, 15, 30],
  fracaoMaxRevisao: 0.4,
  horizonteProvisorioDias: 56,
  intervaloReforcoDias: 3,
  intervaloPraticaDias: 7,
  limiteReforco: 0.6,
};

export type AssuntoPlano = {
  id: string;
  nome: string;
  disciplinaId: string;
  disciplinaNome: string;
  /** Prioridade de 0 a 1 (análise de incidência ou peso do edital). */
  prioridade: number;
  /** Domínio estimado de 0 a 1 (diagnóstico, respostas ou autoavaliação). */
  dominio: number;
  /** Já teve bateria concluída em plano anterior. */
  jaEstudado?: boolean;
};

export type EntradaPlano = {
  hoje: string;
  dataInicio: string;
  dataProva: string | null;
  horasPorDia: number;
  /** 0 = domingo ... 6 = sábado. */
  diasSemana: number[];
  assuntos: AssuntoPlano[];
  config?: Partial<ConfigPlano>;
};

export type TipoAtividadePlano = "estudo" | "recuperacao" | "revisao" | "revisao_leve";

export type AtividadePlanejada = {
  data: string;
  ordem: number;
  tipo: TipoAtividadePlano;
  fase: Fase;
  assuntoId: string | null;
  objetivo: string;
  tempoMin: number;
  qtdQuestoes: number;
  proximaRevisao: string | null;
};

export type ResultadoPlano = {
  inicio: string;
  fim: string | null;
  provisorio: boolean;
  diasRestantes: number | null;
  faseInicial: Fase | null;
  atividades: AtividadePlanejada[];
  cobertura: { priorizados: string[]; reduzidos: string[]; naoEstudados: string[] };
  resumo: { diasDeEstudo: number; baterias: number; questoes: number; revisoes: number };
  avisos: string[];
  sugestoes: string[];
};

export function somarDias(data: string, n: number): string {
  const d = new Date(`${data}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const diaDaSemana = (data: string) => new Date(`${data}T00:00:00Z`).getUTCDay();

/** Fase do planejamento regressivo conforme os dias que faltam para a prova. */
export function faseDoDia(diasAteProva: number | null): Fase | null {
  if (diasAteProva === null) return "base";
  if (diasAteProva <= 0) return null; // dia da prova ou depois: nada programado
  if (diasAteProva === 1) return "vespera";
  if (diasAteProva === 2) return "revisao_leve";
  if (diasAteProva <= 7) return "reta_final";
  if (diasAteProva <= 30) return "intensiva";
  if (diasAteProva <= 90) return "aprofundamento";
  return "base";
}

export const DESCRICAO_FASE: Record<Fase, string> = {
  base: "Construir a base: percorrer o edital, resolver questões e revisar.",
  aprofundamento: "Priorizar assuntos de maior incidência, trabalhar pontos fracos e revisar.",
  intensiva: "Intensificar exercícios nos assuntos relevantes e reduzir os de baixa prioridade.",
  reta_final: "Revisar assuntos prioritários e trabalhar erros; evitar começar conteúdos grandes.",
  revisao_leve: "Revisão leve, resumos e organização. Sem baterias intensivas.",
  vespera: "Revisão opcional e breve, orientações para a prova e descanso.",
};

const OBJETIVO_LEVE: Record<"revisao_leve" | "vespera", string> = {
  revisao_leve: "Revisão leve dos resumos e dos erros anotados, organização dos documentos e do trajeto. Sem baterias de questões.",
  vespera: "Revisão opcional e breve. Separe documento com foto e caneta, confira local e horário da prova e descanse.",
};

/** Pontuação de ordem de estudo: prioridade alta e domínio baixo vêm primeiro. */
function pontuacao(a: AssuntoPlano, fase: Fase): number {
  const pesoPrioridade = fase === "base" ? 0.55 : 0.7;
  return pesoPrioridade * a.prioridade + (1 - pesoPrioridade) * (1 - a.dominio);
}

/** Na reta final e na fase intensiva, assuntos novos só se forem relevantes o bastante. */
function aceitaNovo(a: AssuntoPlano, fase: Fase): boolean {
  if (fase === "reta_final") return a.prioridade >= 0.6;
  if (fase === "intensiva") return a.prioridade >= 0.2;
  return true;
}

export function gerarPlano(e: EntradaPlano): ResultadoPlano {
  const cfg = { ...CONFIG_PADRAO, ...e.config };
  const inicio = e.dataInicio > e.hoje ? e.dataInicio : e.hoje;
  const provisorio = e.dataProva === null;
  const diasRestantes = e.dataProva ? diasEntre(inicio, e.dataProva) : null;
  const fim = e.dataProva ? somarDias(e.dataProva, -1) : somarDias(inicio, cfg.horizonteProvisorioDias - 1);
  const capacidade = Math.round(e.horasPorDia * 60);
  const disponivel = new Set(e.diasSemana);

  const avisos: string[] = [];
  const sugestoes: string[] = [];
  const atividades: AtividadePlanejada[] = [];
  const vazio = (motivo: string): ResultadoPlano => ({
    inicio, fim: null, provisorio, diasRestantes, faseInicial: null, atividades: [],
    cobertura: { priorizados: [], reduzidos: [], naoEstudados: e.assuntos.map((a) => a.id) },
    resumo: { diasDeEstudo: 0, baterias: 0, questoes: 0, revisoes: 0 },
    avisos: [motivo], sugestoes: [],
  });

  if (diasRestantes !== null && diasRestantes <= 0) return vazio("A data da prova já chegou ou passou. Atualize a data para gerar um novo plano.");
  if (!e.assuntos.length) return vazio("Cadastre as disciplinas e os assuntos do edital antes de gerar o plano.");
  if (!disponivel.size) return vazio("Escolha pelo menos um dia da semana para estudar.");

  if (provisorio)
    avisos.push(`A data da prova ainda não foi definida. Este é um plano provisório para as próximas ${cfg.horizonteProvisorioDias / 7} semanas; recalcule quando a data sair.`);
  if (capacidade < cfg.minutosEstudo)
    avisos.push(
      `Uma bateria de ${QUESTOES_POR_ASSUNTO} questões com explicação leva cerca de ${cfg.minutosEstudo} minutos, mais que as suas ${capacidade} minutos por dia. Programamos 1 assunto por dia de estudo; se puder, aumente o tempo diário.`,
    );

  const estado = new Map(e.assuntos.map((a) => [a.id, { estudos: 0, ultimaBateria: null as string | null, jaEstudado: !!a.jaEstudado }]));
  const porId = new Map(e.assuntos.map((a) => [a.id, a]));
  // Revisões pendentes por assunto (só a mais recente vale: revisões acumuladas se fundem)
  const revisoesPendentes = new Map<string, { data: string; numero: number }>();
  let diasDeEstudo = 0;
  let revisoesTotal = 0;

  for (let data = inicio; data <= fim; data = somarDias(data, 1)) {
    const faltam = e.dataProva ? diasEntre(data, e.dataProva) : null;
    const fase = faseDoDia(faltam);
    if (!fase || !disponivel.has(diaDaSemana(data))) continue;
    let ordem = 0;

    if (fase === "revisao_leve" || fase === "vespera") {
      atividades.push({
        data, ordem: ordem++, tipo: "revisao_leve", fase, assuntoId: null, objetivo: OBJETIVO_LEVE[fase],
        tempoMin: Math.min(capacidade, fase === "vespera" ? 20 : cfg.minutosRevisaoLeve), qtdQuestoes: 0, proximaRevisao: null,
      });
      continue;
    }

    diasDeEstudo++;
    // 1) Revisões vencidas, mais antigas primeiro, garantindo espaço para ao menos 1 bateria
    const vencidas = [...revisoesPendentes.entries()]
      .filter(([, r]) => r.data <= data)
      .sort((a, b) => a[1].data.localeCompare(b[1].data) || (porId.get(b[0])!.prioridade - porId.get(a[0])!.prioridade));
    const limiteRevisao = Math.floor(Math.min(capacidade * cfg.fracaoMaxRevisao, Math.max(0, capacidade - cfg.minutosEstudo)) / cfg.minutosRevisao);
    const hojeRevisa = vencidas.slice(0, limiteRevisao);
    let livre = capacidade - hojeRevisa.length * cfg.minutosRevisao;

    // 2) Baterias de 10 questões: quantos assuntos cabem no tempo restante
    let vagas = Math.floor(livre / cfg.minutosEstudo);
    if (vagas === 0 && hojeRevisa.length === 0) vagas = 1; // tempo menor que uma bateria: 1 assunto (com aviso acima)
    const escolhidos: { a: AssuntoPlano; tipo: "estudo" | "recuperacao" }[] = [];
    const disciplinasHoje = new Set<string>();

    const revisaHoje = new Set(hojeRevisa.map(([id]) => id));
    const candidatosNovos = e.assuntos
      .filter((a) => { const s = estado.get(a.id)!; return s.estudos === 0 && !s.jaEstudado && aceitaNovo(a, fase); })
      .sort((a, b) => pontuacao(b, fase) - pontuacao(a, fase));
    // Prática contínua: novas baterias de assuntos já estudados, respeitando um intervalo.
    // Assuntos fracos voltam antes (reforço); na reta final, só os prioritários.
    const candidatosPratica = e.assuntos
      .filter((a) => {
        const s = estado.get(a.id)!;
        if ((s.estudos === 0 && !s.jaEstudado) || revisaHoje.has(a.id)) return false;
        if (fase === "reta_final" && a.prioridade < 0.4 && a.dominio >= cfg.limiteReforco) return false;
        if (fase === "intensiva" && a.prioridade < 0.2 && a.dominio >= cfg.limiteReforco) return false;
        const intervalo = a.dominio < cfg.limiteReforco ? cfg.intervaloReforcoDias : cfg.intervaloPraticaDias;
        return s.ultimaBateria === null || diasEntre(s.ultimaBateria, data) >= intervalo;
      })
      .sort((a, b) => {
        const fa = a.dominio < cfg.limiteReforco ? 1 : 0;
        const fb = b.dominio < cfg.limiteReforco ? 1 : 0;
        const ua = estado.get(a.id)!.ultimaBateria ?? "";
        const ub = estado.get(b.id)!.ultimaBateria ?? "";
        // Rodízio justo: quem teve menos baterias vem antes, para nenhum assunto ficar esquecido
        const ea = estado.get(a.id)!.estudos;
        const eb = estado.get(b.id)!.estudos;
        return fb - fa || ea - eb || pontuacao(b, fase) - pontuacao(a, fase) || ua.localeCompare(ub);
      });

    // Na reta final, a prática dos assuntos vistos vem antes de conteúdo novo
    const filas = fase === "reta_final" ? [candidatosPratica, candidatosNovos] : [candidatosNovos, candidatosPratica];
    for (let passo = 0; passo < 2 && escolhidos.length < vagas; passo++) {
      // passo 0: evita repetir disciplina no mesmo dia; passo 1: aceita repetir se sobrar vaga
      for (const fila of filas) {
        for (const a of fila) {
          if (escolhidos.length >= vagas) break;
          if (escolhidos.some((x) => x.a.id === a.id)) continue;
          if (passo === 0 && disciplinasHoje.has(a.disciplinaId)) continue;
          const reforco = fila === candidatosPratica && a.dominio < cfg.limiteReforco;
          escolhidos.push({ a, tipo: reforco ? "recuperacao" : "estudo" });
          disciplinasHoje.add(a.disciplinaId);
        }
      }
    }
    livre -= escolhidos.length * cfg.minutosEstudo;

    // 3) Sobrou tempo: mais revisões vencidas
    // (um assunto que já tem bateria hoje não recebe também revisão no mesmo dia)
    const comBateria = new Set(escolhidos.map((x) => x.a.id));
    const extras = vencidas
      .slice(hojeRevisa.length)
      .filter(([id]) => !comBateria.has(id))
      .slice(0, Math.max(0, Math.floor(livre / cfg.minutosRevisao)));
    for (const [assuntoId, r] of [...hojeRevisa, ...extras]) {
      atividades.push({
        data, ordem: ordem++, tipo: "revisao", fase, assuntoId,
        objetivo: `Revisão ${r.numero}: reler o resumo e os erros anotados deste assunto e fazer 5 questões rápidas.`,
        tempoMin: cfg.minutosRevisao, qtdQuestoes: TAMANHO_REVISAO, proximaRevisao: null,
      });
      revisoesPendentes.delete(assuntoId);
      revisoesTotal++;
      const proximoIntervalo = cfg.intervalosRevisao[r.numero];
      if (proximoIntervalo) agendarRevisao(assuntoId, somarDias(data, proximoIntervalo - (cfg.intervalosRevisao[r.numero - 1] ?? 0)), r.numero + 1);
    }

    for (const { a, tipo } of escolhidos) {
      const s = estado.get(a.id)!;
      const primeiraVez = s.estudos === 0 && !s.jaEstudado;
      s.estudos++;
      s.ultimaBateria = data;
      // Uma bateria nova não reinicia a sequência de revisões já em andamento
      let proxima = revisoesPendentes.get(a.id)?.data ?? null;
      if (!proxima) {
        const primeira = somarDias(data, cfg.intervalosRevisao[0]);
        if (agendarRevisao(a.id, primeira, 1)) proxima = primeira;
      }
      atividades.push({
        data, ordem: ordem++, tipo, fase, assuntoId: a.id,
        objetivo: tipo === "recuperacao"
          ? `Reforço: nova bateria de ${QUESTOES_POR_ASSUNTO} questões para comparar com o desempenho anterior.`
          : primeiraVez
            ? objetivoEstudo(a, fase)
            : `Prática: nova bateria de ${QUESTOES_POR_ASSUNTO} questões de "${a.nome}" para fixar o conteúdo.`,
        tempoMin: cfg.minutosEstudo, qtdQuestoes: QUESTOES_POR_ASSUNTO, proximaRevisao: proxima,
      });
    }
  }

  function agendarRevisao(assuntoId: string, data: string, numero: number): boolean {
    // Nunca depois do último dia de treino (3 dias antes da prova); os 2 últimos dias são revisão leve
    if (e.dataProva && diasEntre(data, e.dataProva) < 3) return false;
    if (!e.dataProva && data > fim) return false;
    revisoesPendentes.set(assuntoId, { data, numero });
    return true;
  }

  // Cobertura e avisos honestos
  const estudados = e.assuntos.filter((a) => estado.get(a.id)!.estudos > 0 || estado.get(a.id)!.jaEstudado);
  const naoEstudados = e.assuntos.filter((a) => !estudados.includes(a)).sort((x, y) => y.prioridade - x.prioridade);
  const reduzidos = estudados.filter((a) => {
    const s = estado.get(a.id)!;
    return (a.dominio < cfg.limiteReforco && s.estudos + (s.jaEstudado ? 1 : 0) < 2) || !atividades.some((x) => x.tipo === "revisao" && x.assuntoId === a.id);
  });
  const priorizados = estudados.filter((a) => a.prioridade >= 0.4 && !reduzidos.includes(a));
  const baterias = atividades.filter((a) => a.qtdQuestoes > 0).length;

  if (naoEstudados.length) {
    avisos.push(
      `Com o tempo disponível não é possível estudar todos os ${e.assuntos.length} assuntos: ${naoEstudados.length} ficarão sem bateria neste plano. Priorizamos os de maior incidência e peso e os seus pontos fracos.`,
    );
    sugestoes.push("Se puder, aumente as horas por dia ou inclua mais dias da semana e recalcule o plano.");
  }
  if (reduzidos.length) avisos.push(`${reduzidos.length} assunto(s) terão cobertura reduzida (sem bateria de reforço ou sem revisão antes da prova).`);
  if (e.assuntos.length && naoEstudados.length / e.assuntos.length > 0.5)
    avisos.push("Risco alto: menos da metade do edital será estudada até a prova. Concentre-se nos assuntos priorizados.");
  if (diasRestantes !== null && diasRestantes <= 2)
    avisos.push("Faltam 2 dias ou menos: não há tempo para novas baterias. O plano tem só revisão leve, organização e descanso.");
  if (revisoesPendentes.size > 0 && provisorio === false) {
    const atrasadas = [...revisoesPendentes.values()].filter((r) => r.data <= fim).length;
    if (atrasadas) avisos.push(`${atrasadas} revisão(ões) não couberam no tempo disponível e foram deixadas de fora.`);
  }
  if (baterias === 0 && (diasRestantes === null || diasRestantes > 2))
    avisos.push("Nenhuma bateria coube nos dias disponíveis até a prova. Verifique os dias da semana escolhidos.");
  avisos.push("O plano organiza o seu tempo de estudo; ele não garante aprovação nem domínio de todo o edital.");

  return {
    inicio,
    fim,
    provisorio,
    diasRestantes,
    faseInicial: faseDoDia(diasRestantes),
    atividades,
    cobertura: { priorizados: priorizados.map((a) => a.id), reduzidos: reduzidos.map((a) => a.id), naoEstudados: naoEstudados.map((a) => a.id) },
    resumo: { diasDeEstudo, baterias, questoes: baterias * QUESTOES_POR_ASSUNTO, revisoes: revisoesTotal },
    avisos,
    sugestoes,
  };
}

function objetivoEstudo(a: AssuntoPlano, fase: Fase): string {
  if (a.dominio < 0.4) return `Aprender a base de "${a.nome}" com explicação simples e resolver ${QUESTOES_POR_ASSUNTO} questões.`;
  if (fase === "reta_final") return `Exercícios selecionados de "${a.nome}", assunto de alta prioridade: ${QUESTOES_POR_ASSUNTO} questões.`;
  return `Estudar "${a.nome}" e resolver ${QUESTOES_POR_ASSUNTO} questões para medir o domínio.`;
}
