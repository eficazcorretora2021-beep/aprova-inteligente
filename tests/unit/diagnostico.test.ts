import { describe, expect, it } from "vitest";
import { questaoAvaliavel, resultadoDiagnostico, selecionarQuestoesDiagnostico, type QuestaoDisponivel } from "@/lib/diagnostico/selecionar";

const q = (id: string, disciplinaId: string, assuntoId: string | null, extra: Partial<QuestaoDisponivel> = {}): QuestaoDisponivel => ({
  id, disciplinaId, assuntoId, gabarito: "A", gabaritoStatus: "definitivo", prioridade: 0.5, ...extra,
});

describe("seleção das questões do diagnóstico", () => {
  it("só usa questões com gabarito conhecido e não anuladas", () => {
    expect(questaoAvaliavel({ gabarito: "B", gabaritoStatus: "preliminar" })).toBe(true);
    expect(questaoAvaliavel({ gabarito: "ANULADA", gabaritoStatus: "anulada" })).toBe(false);
    expect(questaoAvaliavel({ gabarito: null, gabaritoStatus: "desconhecido" })).toBe(false);
    const ids = selecionarQuestoesDiagnostico([q("1", "pt", "a"), q("2", "pt", "b", { gabarito: null, gabaritoStatus: "desconhecido" }), q("3", "pt", "c", { gabarito: "ANULADA", gabaritoStatus: "anulada" })]);
    expect(ids).toEqual(["1"]);
  });

  it("no máximo 5 por disciplina, assuntos variados e disciplinas intercaladas", () => {
    const lista = [
      ...Array.from({ length: 8 }, (_, i) => q(`pt${i}`, "pt", i < 4 ? "crase" : `pt-a${i}`, { prioridade: i < 4 ? 0.9 : 0.5 })),
      ...Array.from({ length: 3 }, (_, i) => q(`mt${i}`, "mt", `mt-a${i}`)),
    ];
    const ids = selecionarQuestoesDiagnostico(lista);
    expect(ids.filter((x) => x.startsWith("pt"))).toHaveLength(5);
    expect(ids.filter((x) => x.startsWith("mt"))).toHaveLength(3);
    expect(ids.slice(0, 2).map((x) => x.slice(0, 2)).sort()).toEqual(["mt", "pt"]);
    // português: só 1 de crase na primeira passada (assuntos variados)
    const pt = ids.filter((x) => x.startsWith("pt"));
    expect(pt.filter((x) => Number(x.slice(2)) < 4)).toHaveLength(1);
  });

  it("não repete questões já respondidas e limita o total", () => {
    const lista = Array.from({ length: 10 }, (_, d) => Array.from({ length: 6 }, (_, i) => q(`d${d}q${i}`, `d${d}`, `d${d}a${i}`))).flat();
    expect(selecionarQuestoesDiagnostico(lista)).toHaveLength(30);
    expect(selecionarQuestoesDiagnostico(lista, new Set(["d0q0"]))).not.toContain("d0q0");
  });
});

describe("resultado do diagnóstico", () => {
  it("calcula por disciplina e assunto e nunca declara domínio com poucas questões", () => {
    const r = resultadoDiagnostico([
      { disciplinaId: "pt", assuntoId: "crase", correta: true, tempoSegundos: 60 },
      { disciplinaId: "pt", assuntoId: "crase", correta: true, tempoSegundos: 120 },
      { disciplinaId: "pt", assuntoId: "conc", correta: false, tempoSegundos: null },
      { disciplinaId: "mt", assuntoId: null, correta: false, tempoSegundos: 30 },
    ]);
    expect(r.percentual).toBe(50);
    const pt = r.disciplinas.find((d) => d.id === "pt")!;
    expect(pt.percentual).toBe(66.7);
    expect(pt.classificacao.confiancaBaixa).toBe(true);
    expect(r.assuntos.find((a) => a.id === "crase")!.tempoMedio).toBe(90);
    expect(r.assuntos.every((a) => a.classificacao.status !== "dominio_consistente")).toBe(true);
    expect(r.assuntos.map((a) => a.id).sort()).toEqual(["conc", "crase"]);
  });
  it("sem respostas avisa que usa só a autoavaliação", () => {
    expect(resultadoDiagnostico([]).avisos[0]).toContain("autoavaliação");
  });
});
