import { describe, expect, it } from "vitest";
import { precisaRecuperacao, resumirBateria, selecionarBateria, tipoDaBanca, TAMANHO_BATERIA, type Candidata } from "@/lib/questoes/bateria";

const c = (id: string, origem: Candidata["origem"], respondidaEm: string | null = null, reportada = false): Candidata => ({ id, origem, respondidaEm, reportada });

describe("montagem da bateria", () => {
  it("sempre no máximo 10 questões", () => {
    const lista = Array.from({ length: 25 }, (_, i) => c(`q${String(i).padStart(2, "0")}`, "inedita_ia"));
    expect(selecionarBateria(lista, { permitirRepetidas: true })).toHaveLength(TAMANHO_BATERIA);
  });
  it("oficiais antes de adaptadas e de inéditas de IA", () => {
    const r = selecionarBateria([c("a", "inedita_ia"), c("b", "adaptada"), c("c", "oficial")], { permitirRepetidas: false });
    expect(r).toEqual(["c", "b", "a"]);
  });
  it("não repete respondidas, a menos que falte; aí repete as mais antigas", () => {
    const lista = [c("nova", "inedita_ia"), c("velha", "oficial", "2026-01-01"), c("recente", "oficial", "2026-12-01")];
    expect(selecionarBateria(lista, { permitirRepetidas: false })).toEqual(["nova"]);
    expect(selecionarBateria(lista, { permitirRepetidas: true })).toEqual(["nova", "velha", "recente"]);
  });
  it("nunca usa questões reportadas ou excluídas", () => {
    const lista = [c("rep", "oficial", null, true), c("exc", "oficial"), c("ok", "oficial")];
    expect(selecionarBateria(lista, { permitirRepetidas: true, excluir: new Set(["exc"]) })).toEqual(["ok"]);
  });
  it("formato pela banca: Cebraspe é certo/errado", () => {
    expect(tipoDaBanca("CEBRASPE")).toBe("certo_errado");
    expect(tipoDaBanca("Cespe/UnB")).toBe("certo_errado");
    expect(tipoDaBanca("FGV")).toBe("multipla_escolha");
    expect(tipoDaBanca(null)).toBe("multipla_escolha");
  });
});

describe("resultado e recuperação", () => {
  const resp = (acertos: number, total: number) =>
    Array.from({ length: total }, (_, i) => ({ correta: i < acertos, tempo_segundos: i === 0 ? null : 60 }));
  it("resumo com percentual e tempo médio", () => {
    expect(resumirBateria(resp(7, 10))).toEqual({ respondidas: 10, acertos: 7, percentual: 70, tempoMedio: 60 });
    expect(resumirBateria([])).toEqual({ respondidas: 0, acertos: 0, percentual: null, tempoMedio: null });
  });
  it("recuperação abaixo de 60% com pelo menos 5 respostas", () => {
    expect(precisaRecuperacao(resumirBateria(resp(5, 10)))).toBe(true);
    expect(precisaRecuperacao(resumirBateria(resp(6, 10)))).toBe(false);
    expect(precisaRecuperacao(resumirBateria(resp(0, 4)))).toBe(false);
  });
});
