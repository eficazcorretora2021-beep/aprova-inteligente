import { describe, expect, it } from "vitest";
import { calcularIncidencia, classificarPrioridade, confiancaDaAmostra, pesoRecencia, type EntradaIncidencia } from "@/lib/analise/incidencia";

const base = (): EntradaIncidencia => ({
  hoje: "2027-01-10",
  dataProva: "2027-07-10",
  disciplinas: [
    { id: "pt", nome: "Português", peso: 2, qtdPrevista: 15 },
    { id: "mat", nome: "Matemática", peso: 1, qtdPrevista: 10 },
  ],
  assuntos: [
    { id: "crase", disciplinaId: "pt", nome: "Crase" },
    { id: "interp", disciplinaId: "pt", nome: "Interpretação" },
    { id: "porc", disciplinaId: "mat", nome: "Porcentagem" },
    { id: "geo", disciplinaId: "mat", nome: "Geometria" },
  ],
  provas: [
    { id: "p1", ano: 2026, relevancia: 5 },
    { id: "p2", ano: 2024, relevancia: 4 },
    { id: "p3", ano: 2020, relevancia: 2 },
  ],
  questoes: [
    ...["p1", "p2", "p3"].flatMap((p) => [
      { provaId: p, disciplinaId: "pt", assuntoId: "interp" },
      { provaId: p, disciplinaId: "pt", assuntoId: "interp" },
      { provaId: p, disciplinaId: "mat", assuntoId: "porc" },
    ]),
    { provaId: "p3", disciplinaId: "pt", assuntoId: "crase" },
    { provaId: "p3", disciplinaId: "mat", assuntoId: null },
  ],
});

describe("incidência por assunto", () => {
  const r = calcularIncidencia(base());
  const linha = (id: string) => r.assuntos.find((a) => a.assuntoId === id)!;

  it("conta questões, provas com ocorrência e frequência", () => {
    expect(linha("interp")).toMatchObject({ questoes: 6, provasComOcorrencia: 3, frequencia: 1 });
    expect(linha("crase")).toMatchObject({ questoes: 1, provasComOcorrencia: 1, frequencia: 0.333 });
    expect(linha("geo")).toMatchObject({ questoes: 0, provasComOcorrencia: 0, frequencia: 0 });
  });

  it("calcula percentuais dentro da disciplina e no total", () => {
    expect(linha("interp").percentualNaDisciplina).toBe(85.71); // 6 de 7 de português
    expect(linha("porc").percentualNaDisciplina).toBe(75); // 3 de 4 de matemática
    expect(linha("interp").percentualGeral).toBe(54.55); // 6 de 11
  });

  it("ordena por prioridade: o que mais cai e pesa vem primeiro", () => {
    expect(r.assuntos[0].assuntoId).toBe("interp");
    expect(r.assuntos.at(-1)!.assuntoId).toBe("geo");
    expect(linha("interp").prioridade).toBe("muito_alta");
    expect(linha("geo").prioridade).toBe("baixa");
  });

  it("ocorrência recente pesa mais que antiga", () => {
    const e = base();
    e.questoes = [
      { provaId: "p1", disciplinaId: "pt", assuntoId: "crase" }, // 2026
      { provaId: "p3", disciplinaId: "pt", assuntoId: "interp" }, // 2020
    ];
    e.provas = e.provas.map((p) => ({ ...p, relevancia: 5 }));
    const x = calcularIncidencia(e);
    const crase = x.assuntos.find((a) => a.assuntoId === "crase")!;
    const interp = x.assuntos.find((a) => a.assuntoId === "interp")!;
    expect(crase.pontuacao).toBeGreaterThan(interp.pontuacao);
  });

  it("informa questões sem assunto e a natureza da frequência", () => {
    expect(r.questoesSemAssunto).toBe(1);
    expect(r.avisos.join(" ")).toMatch(/não garante/);
    expect(r.avisos.join(" ")).toMatch(/1 questão\(ões\) ainda não foram ligadas/);
  });

  it("totais por disciplina", () => {
    expect(r.disciplinas).toEqual([
      { disciplinaId: "pt", nome: "Português", questoes: 7, percentualGeral: 63.64, pesoEdital: 1 },
      { disciplinaId: "mat", nome: "Matemática", questoes: 4, percentualGeral: 36.36, pesoEdital: 0.333 },
    ]);
  });
});

describe("cenários do comando mestre", () => {
  it("concurso sem provas anteriores: só o peso do edital, confiança 'sem dados'", () => {
    const e = base();
    e.provas = [];
    e.questoes = [];
    const r = calcularIncidencia(e);
    expect(r.confianca).toBe("sem_dados");
    expect(r.avisos.join(" ")).toMatch(/só o peso das disciplinas/);
    // Português pesa mais no edital, então seus assuntos vêm antes
    expect(r.assuntos.slice(0, 2).map((a) => a.disciplinaId)).toEqual(["pt", "pt"]);
    expect(r.assuntos.every((a) => a.questoes === 0)).toBe(true);
  });

  it("amostra pequena tem confiança baixa", () => {
    expect(confiancaDaAmostra(2, 40)).toBe("baixa");
    expect(confiancaDaAmostra(4, 200)).toBe("media");
    expect(confiancaDaAmostra(8, 400)).toBe("alta");
    expect(calcularIncidencia(base()).confianca).toBe("baixa");
  });

  it("perto da prova: assuntos que nunca caíram ficam com prioridade baixa", () => {
    const e = base();
    e.dataProva = "2027-01-30"; // 20 dias
    e.disciplinas[1].peso = 10;
    const r = calcularIncidencia(e);
    expect(r.diasAteProva).toBe(20);
    expect(r.assuntos.find((a) => a.assuntoId === "geo")!.prioridade).toBe("baixa");
  });

  it("desempenho fraco do candidato sobe a prioridade", () => {
    const e = base();
    const antes = calcularIncidencia(e).assuntos.find((a) => a.assuntoId === "crase")!.pontuacao;
    e.desempenho = { crase: 30 };
    const depois = calcularIncidencia(e).assuntos.find((a) => a.assuntoId === "crase")!.pontuacao;
    expect(depois).toBeGreaterThan(antes);
  });

  it("disciplina sem peso/quantidade: avisa e usa 1", () => {
    const e = base();
    e.disciplinas[0].peso = null;
    expect(calcularIncidencia(e).avisos.join(" ")).toMatch(/consideramos valor 1/);
  });

  it("questões de provas fora da amostra são ignoradas", () => {
    const e = base();
    e.questoes.push({ provaId: "fora", disciplinaId: "pt", assuntoId: "crase" });
    expect(calcularIncidencia(e).totalQuestoes).toBe(11);
  });
});

describe("funções auxiliares", () => {
  it("recência", () => {
    expect(pesoRecencia(2027, 2027)).toBe(1);
    expect(pesoRecencia(2024, 2027)).toBe(0.5);
    expect(pesoRecencia(null, 2027)).toBe(0.5);
  });
  it("faixas de prioridade", () => {
    expect([0.7, 0.45, 0.25, 0.1].map(classificarPrioridade)).toEqual(["muito_alta", "alta", "media", "baixa"]);
  });
});
