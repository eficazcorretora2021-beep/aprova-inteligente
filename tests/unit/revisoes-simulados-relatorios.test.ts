import { describe, expect, it } from "vitest";
import { dataDaRevisao, proximaRevisao, ultimoDiaDeTreino, INTERVALOS_REVISAO } from "@/lib/revisao/espacada";
import { analisarSimulado, distribuirAssuntos, distribuirSimulado, repartir, type RespostaSimulado } from "@/lib/simulados/distribuir";
import { simuladoPermitido, variacao } from "@/lib/simulados/regras";
import { classificarAssuntosDaSemana, montarRelatorio, planoDoDia, semanaAtual, semanasCompletas, type EntradaRelatorio } from "@/lib/relatorios/semanal";
import { tamanhoDaAtividade } from "@/lib/questoes/bateria";
import { rotuloOrigem } from "@/lib/questoes/origem";

describe("revisão espaçada", () => {
  it("começa com 1 dia e segue 1, 7, 15, 30 com bons resultados", () => {
    let e = proximaRevisao(null, null, false);
    expect(e).toMatchObject({ numero: 1, intervalo: 1, motivo: "inicio" });
    const vistos = [e.intervalo];
    for (let i = 0; i < 3; i++) {
      e = proximaRevisao(e, 90, false);
      vistos.push(e.intervalo);
    }
    expect(vistos).toEqual(INTERVALOS_REVISAO);
    expect(proximaRevisao(e, 90, false)).toMatchObject({ intervalo: 60, motivo: "avancou" });
  });
  it("antecipa quando erra (abaixo de 60%) e mantém com resultado médio", () => {
    expect(proximaRevisao({ numero: 3, intervalo: 15 }, 40, true)).toMatchObject({ numero: 1, intervalo: 1, motivo: "antecipada" });
    expect(proximaRevisao({ numero: 3, intervalo: 15 }, 70, false)).toMatchObject({ numero: 3, intervalo: 15, motivo: "mantida" });
  });
  it("amplia o intervalo com domínio consistente, até 60 dias", () => {
    expect(proximaRevisao({ numero: 2, intervalo: 7 }, 100, true)).toMatchObject({ numero: 3, intervalo: 23, motivo: "ampliada" });
    expect(proximaRevisao({ numero: 4, intervalo: 50 }, 100, true).intervalo).toBe(60);
  });
  it("nunca agenda revisão com questões nos 2 dias antes da prova", () => {
    expect(ultimoDiaDeTreino("2027-03-10")).toBe("2027-03-07");
    expect(dataDaRevisao("2027-03-01", 1, "2027-03-10")).toBe("2027-03-02");
    expect(dataDaRevisao("2027-03-01", 15, "2027-03-10")).toBe("2027-03-07");
    expect(dataDaRevisao("2027-03-07", 1, "2027-03-10")).toBeNull();
    expect(dataDaRevisao("2027-03-01", 30, null)).toBe("2027-03-31");
  });
  it("revisão usa 5 questões; estudo e recuperação, 10", () => {
    expect(tamanhoDaAtividade("revisao")).toBe(5);
    expect(tamanhoDaAtividade("estudo")).toBe(10);
    expect(tamanhoDaAtividade("recuperacao")).toBe(10);
  });
});

describe("distribuição do simulado", () => {
  it("reparte com soma exata", () => {
    expect(repartir(10, [1, 1, 1])).toEqual([4, 3, 3]);
    expect(repartir(7, [0, 0])).toEqual([4, 3]);
    expect(repartir(0, [1, 2])).toEqual([0, 0]);
  });
  it("usa a quantidade do edital quando todas as disciplinas informam", () => {
    const d = distribuirSimulado([{ id: "a", nome: "A", peso: 1, prevista: 10 }, { id: "b", nome: "B", peso: 2, prevista: 20 }], null);
    expect(d.estimada).toBe(false);
    expect(d.total).toBe(30);
    expect(d.porDisciplina.get("b")).toBe(20);
  });
  it("estima pelo peso quando o edital não informa tudo (e marca como estimada)", () => {
    const d = distribuirSimulado([{ id: "a", nome: "A", peso: 1, prevista: 10 }, { id: "b", nome: "B", peso: 3, prevista: null }], 20);
    expect(d.estimada).toBe(true);
    expect(d.porDisciplina.get("a")).toBe(5);
    expect(d.porDisciplina.get("b")).toBe(15);
  });
  it("com total pedido, mantém a proporção do edital mas marca como estimada", () => {
    const d = distribuirSimulado([{ id: "a", nome: "A", peso: null, prevista: 10 }, { id: "b", nome: "B", peso: null, prevista: 30 }], 20);
    expect([d.porDisciplina.get("a"), d.porDisciplina.get("b"), d.estimada]).toEqual([5, 15, true]);
  });
  it("cobre o máximo de assuntos e dá mais questões aos prioritários", () => {
    const m = distribuirAssuntos(5, [{ id: "x", prioridade: 0.1 }, { id: "y", prioridade: 1 }, { id: "z", prioridade: 0.5 }]);
    expect([...m.values()].reduce((a, b) => a + b, 0)).toBe(5);
    expect(m.get("y")!).toBeGreaterThanOrEqual(m.get("x")!);
    expect(m.size).toBe(3);
    expect(distribuirAssuntos(2, [{ id: "x", prioridade: 0.1 }, { id: "y", prioridade: 1 }, { id: "z", prioridade: 0.5 }]).has("x")).toBe(false);
  });
});

describe("análise do simulado", () => {
  const r = (d: string, a: string, correta: boolean, respondida = true, tempo: number | null = 60): RespostaSimulado => ({
    disciplinaId: d, disciplinaNome: d.toUpperCase(), assuntoId: a, assuntoNome: `Assunto ${a}`, correta, tempo, respondida,
  });
  it("calcula acertos, brancos, pontuação com peso e pontos fracos", () => {
    const lista = [r("p", "1", true), r("p", "1", true), r("p", "1", true), r("m", "2", false), r("m", "2", false), r("m", "2", false, false, null)];
    const a = analisarSimulado(lista, new Map([["p", 2], ["m", 1]]), 300);
    expect(a).toMatchObject({ total: 6, respondidas: 5, acertos: 3, erros: 2, emBranco: 1, percentual: 50, pontuacao: 6, pontuacaoMaxima: 9 });
    expect(a.pontosFortes).toEqual(["P"]);
    expect(a.pontosFracos).toEqual(["Assunto 2"]);
    expect(a.recomendacoes.join(" ")).toMatch(/em branco/);
    expect(a.recomendacoes.join(" ")).toMatch(/tendências/);
    expect(a.porDisciplina[0].nome).toBe("M");
  });
  it("compara com o anterior e bloqueia nos 2 últimos dias", () => {
    expect(variacao(70, 55.5)).toBe(14.5);
    expect(variacao(70, null)).toBeNull();
    expect(simuladoPermitido("2027-03-01", "2027-03-10").ok).toBe(true);
    expect(simuladoPermitido("2027-03-08", "2027-03-10").ok).toBe(false);
    expect(simuladoPermitido("2027-03-11", "2027-03-10").ok).toBe(false);
    expect(simuladoPermitido("2027-03-01", null).ok).toBe(true);
  });
  it("questão inédita de IA nunca aparece como oficial", () => {
    expect(rotuloOrigem({ origem: "inedita_ia", ano: null, provas: null }).rotulo).toMatch(/Inédita criada por IA/);
    expect(rotuloOrigem({ origem: "oficial", ano: 2022, provas: { nome: "Prova X", ano: null } }).rotulo).toBe("Questão oficial · Prova X (2022)");
  });
});

describe("relatório semanal", () => {
  it("semanas de 7 dias a partir do início, só as completas", () => {
    const s = semanasCompletas("2027-01-01", "2027-01-15");
    expect(s.map((x) => [x.inicio, x.fim])).toEqual([["2027-01-01", "2027-01-07"], ["2027-01-08", "2027-01-14"]]);
    expect(semanasCompletas("2027-01-01", "2027-01-07")).toEqual([]);
    expect(semanaAtual("2027-01-01", "2027-01-15")).toEqual({ inicio: "2027-01-15", fim: "2027-01-21", numero: 3 });
    expect(semanaAtual("2027-01-10", "2027-01-05")).toBeNull();
  });
  it("conta só a versão do plano que valia no dia", () => {
    const planos = [{ id: "v2", criadoEm: "2027-01-05" }, { id: "v1", criadoEm: "2027-01-01" }];
    expect(planoDoDia(planos, "2027-01-03")).toBe("v1");
    expect(planoDoDia(planos, "2027-01-05")).toBe("v2");
    expect(planoDoDia(planos, "2026-12-30")).toBe("v1");
  });
  it("classifica assuntos da semana pelas respostas", () => {
    const nomes = new Map([["a", { nome: "A" }], ["b", { nome: "B" }]]);
    const resp = [...Array(5).fill({ assuntoId: "a", correta: true }), { assuntoId: "b", correta: false }, { assuntoId: "b", correta: false }, { assuntoId: "b", correta: true }];
    expect(classificarAssuntosDaSemana(resp, nomes)).toEqual({ dominados: ["A"], comDificuldade: ["B"] });
  });
  it("monta números, compara com a semana anterior e não pune atividades não feitas", () => {
    const base: EntradaRelatorio = {
      semana: { inicio: "2027-01-08", fim: "2027-01-14", numero: 2 },
      atividades: [
        { data: "2027-01-08", tipo: "estudo", status: "concluida", assuntoId: "a", qtdQuestoes: 10, tempoMin: 45 },
        { data: "2027-01-09", tipo: "estudo", status: "nao_realizada", assuntoId: "b", qtdQuestoes: 10, tempoMin: 45 },
        { data: "2027-01-10", tipo: "reforco_aula", status: "concluida", assuntoId: "a", qtdQuestoes: 0, tempoMin: 25 },
      ],
      respostas: [...Array(8).fill({ assuntoId: "a", correta: true, tempo: 60 }), { assuntoId: "a", correta: false, tempo: 60 }, { assuntoId: "a", correta: false, tempo: 60 }],
      assuntos: new Map([["a", { nome: "Porcentagem", disciplinaId: "m" }], ["b", { nome: "Crase", disciplinaId: "p" }]]),
      disciplinas: new Map([["m", "Matemática"], ["p", "Português"]]),
      dominados: ["Porcentagem"], comDificuldade: [], aulasRecomendadas: 2, aulasAssistidas: 1, revisoesPendentes: 0, simulados: 0, diasAteProva: 40,
      anterior: null,
    };
    const semana1 = montarRelatorio({ ...base, semana: { inicio: "2027-01-01", fim: "2027-01-07", numero: 1 }, respostas: base.respostas.slice(0, 5), atividades: [] });
    const d = montarRelatorio({ ...base, anterior: semana1 });
    expect(d).toMatchObject({ questoesProgramadas: 20, questoesRealizadas: 10, corretas: 8, incorretas: 2, percentual: 80, tempoEstudoMin: 35, naoRealizadas: 1 });
    expect(d.assuntosEstudados).toEqual(["Porcentagem"]);
    expect(d.disciplinasEstudadas).toEqual(["Matemática"]);
    expect(d.comparacao).toEqual({ questoes: 5, percentual: -20 });
    expect(d.porDisciplina[0]).toMatchObject({ nome: "Matemática", percentual: 80, percentualAnterior: 100 });
    expect(d.recomendacoes[0]).toMatch(/Sem problema: recalcule o plano/);
    expect(d.recomendacoes.join(" ")).toMatch(/Nenhum simulado/);
    expect(d.recomendacoes.join(" ")).not.toMatch(/penal|culpa|falhou/i);
  });
});
