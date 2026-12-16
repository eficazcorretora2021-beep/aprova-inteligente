import { describe, expect, it } from "vitest";
import { calcularPainel, concursoPadrao, formatarHoras, type EntradaPainel } from "@/lib/painel/indicadores";

const hoje = "2027-02-10";
const assuntos = new Map([
  ["a1", { nome: "Porcentagem", disciplinaId: "m" }],
  ["a2", { nome: "Crase", disciplinaId: "p" }],
  ["a3", { nome: "Regência", disciplinaId: "p" }],
  ["a4", { nome: "Frações", disciplinaId: "m" }],
]);
const disciplinas = new Map([["m", "Matemática"], ["p", "Português"]]);
const at = (id: string, data: string, tipo: string, status: string, assuntoId: string | null, qtd = 10, tempo = 45) => ({ id, data, tipo, status, assuntoId, qtdQuestoes: qtd, tempoMin: tempo });

function entrada(extra: Partial<EntradaPainel> = {}): EntradaPainel {
  return {
    hoje, dataProva: "2027-03-12", assuntos, disciplinas,
    atividades: [
      at("e1", "2027-02-08", "estudo", "concluida", "a1"),
      at("e2", "2027-02-09", "estudo", "nao_realizada", "a2"),
      at("r1", "2027-02-09", "revisao", "pendente", "a1", 5, 15),
      at("e3", hoje, "estudo", "pendente", "a3"),
      at("au", hoje, "reforco_aula", "concluida", "a2", 0, 25),
      at("d1", "2027-02-11", "descanso", "pendente", null, 0, 0),
      at("e4", "2027-02-12", "estudo", "pendente", "a4"),
      at("r2", "2027-02-15", "revisao", "pendente", "a1", 5, 15),
    ],
    respostas: [
      ...Array.from({ length: 10 }, (_, i) => ({ assuntoId: "a1", correta: i < 3, tempo: 60 })),
      { assuntoId: "a2", correta: true, tempo: 120 },
      { assuntoId: "outro-concurso", correta: true, tempo: 999 },
    ],
    desempenho: [{ assuntoId: "a1", respondidas: 10, acertos: 3, sessoes: 2 }, { assuntoId: "a2", respondidas: 1, acertos: 1, sessoes: 1 }],
    ...extra,
  };
}

describe("painel principal", () => {
  it("calcula dias restantes, questões, acertos e horas estimadas só com dados do concurso", () => {
    const p = calcularPainel(entrada());
    expect(p.diasRestantes).toBe(30);
    expect(p.questoes).toBe(11);
    expect(p.acertos).toBe(4);
    expect(p.percentual).toBe(36.4);
    // 12 min nas questões + 25 min da aula concluída (sem questões)
    expect(p.minutosEstudo).toBe(37);
    expect(formatarHoras(p.minutosEstudo)).toBe("37 min");
    expect(formatarHoras(135)).toBe("2 h 15 min");
  });
  it("progresso do edital e do planejamento (descanso não conta)", () => {
    const p = calcularPainel(entrada());
    expect(p.edital).toEqual({ estudados: 2, total: 4, percentual: 50 });
    expect(p.plano).toMatchObject({ concluidasAteHoje: 2, programadasAteHoje: 5, concluidasTotal: 2, total: 7, percentual: 40 });
  });
  it("desempenho por disciplina, situação dos assuntos e assuntos críticos com amostra mínima", () => {
    const p = calcularPainel(entrada());
    expect(p.porDisciplina).toEqual([
      { id: "m", nome: "Matemática", respondidas: 10, acertos: 3, percentual: 30 },
      { id: "p", nome: "Português", respondidas: 1, acertos: 1, percentual: 100 },
    ]);
    expect(p.criticos).toEqual([{ id: "a1", nome: "Porcentagem", disciplina: "Matemática", percentual: 30, respondidas: 10 }]);
    // Crase com 1 resposta (100%) não vira "domínio"
    expect(p.porStatus).toMatchObject({ necessita_reforco: 1, em_desenvolvimento: 1, nao_iniciado: 2, dominio_consistente: 0 });
  });
  it("hoje, revisões atrasadas e próximas atividades", () => {
    const p = calcularPainel(entrada());
    expect(p.hoje.map((a) => a.id)).toEqual(["e3", "au"]);
    expect(p.revisoesAtrasadas.map((a) => a.id)).toEqual(["r1"]);
    expect(p.revisoesPendentes).toBe(1); // a de 15/02 ainda não venceu
    expect(p.proximas.map((a) => a.id)).toEqual(["e4", "r2"]);
  });
  it("sem plano, sem respostas e sem data da prova", () => {
    const p = calcularPainel(entrada({ atividades: [], respostas: [], desempenho: [], dataProva: null }));
    expect(p).toMatchObject({ diasRestantes: null, questoes: 0, percentual: null, minutosEstudo: 0, criticos: [], hoje: [], proximas: [] });
    expect(p.plano.percentual).toBeNull();
  });
  it("concurso padrão: prova futura mais próxima; sem datas, o mais recente", () => {
    const lista = [
      { id: "passado", data_prova: "2027-01-01", created_at: "2026-12-01T00:00:00Z" },
      { id: "longe", data_prova: "2027-09-01", created_at: "2026-11-01T00:00:00Z" },
      { id: "perto", data_prova: "2027-03-01", created_at: "2026-10-01T00:00:00Z" },
    ];
    expect(concursoPadrao(lista, hoje)).toBe("perto");
    expect(concursoPadrao([{ id: "a", data_prova: null, created_at: "2026-01-01" }, { id: "b", data_prova: null, created_at: "2026-02-01" }], hoje)).toBe("b");
    expect(concursoPadrao([], hoje)).toBeNull();
  });
});
