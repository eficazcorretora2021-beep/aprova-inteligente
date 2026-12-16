import { describe, expect, it } from "vitest";
import { classificarDominio, estimativaDominio, nivelReforco } from "@/lib/desempenho/dominio";

describe("classificação de domínio", () => {
  it("sem respostas: não iniciado", () => {
    expect(classificarDominio({ respondidas: 0, acertos: 0, sessoes: 0 }).status).toBe("nao_iniciado");
  });
  it("poucas respostas nunca viram domínio, mesmo com 100%", () => {
    const c = classificarDominio({ respondidas: 5, acertos: 5, sessoes: 1 });
    expect(c.status).not.toBe("dominio_consistente");
    expect(c.confiancaBaixa).toBe(true);
    expect(c.reforco).toBeNull();
  });
  it("bom resultado numa sessão só fica em revisão; em duas sessões vira domínio", () => {
    expect(classificarDominio({ respondidas: 10, acertos: 9, sessoes: 1 }).status).toBe("em_revisao");
    expect(classificarDominio({ respondidas: 20, acertos: 17, sessoes: 2 }).status).toBe("dominio_consistente");
  });
  it("desempenho recente ruim derruba o domínio", () => {
    expect(classificarDominio({ respondidas: 30, acertos: 24, sessoes: 3, percentualRecente: 30 }).status).toBe("necessita_reforco");
  });
  it("faixas de reforço do comando mestre", () => {
    expect(nivelReforco(39.9)).toBe("intensivo");
    expect(nivelReforco(40)).toBe("complementar");
    expect(nivelReforco(59)).toBe("complementar");
    expect(nivelReforco(60)).toBe("acompanhar");
    expect(nivelReforco(74)).toBe("acompanhar");
    expect(nivelReforco(75)).toBe("manter");
  });
  it("questões difíceis pesam a favor", () => {
    expect(classificarDominio({ respondidas: 10, acertos: 7, sessoes: 2, dificuldadeMedia: 5 }).status).toBe("dominio_consistente");
    expect(classificarDominio({ respondidas: 10, acertos: 7, sessoes: 2, dificuldadeMedia: 3 }).status).toBe("em_desenvolvimento");
  });
});

describe("estimativa de domínio para o plano", () => {
  it("sem respostas usa a autoavaliação", () => {
    expect(estimativaDominio(null, "nunca_estudei")).toBe(0.1);
    expect(estimativaDominio(null, null)).toBe(0.3);
  });
  it("com poucas respostas mistura; com muitas, vale o desempenho", () => {
    expect(estimativaDominio({ respondidas: 5, acertos: 5, sessoes: 1 }, "nunca_estudei")).toBe(0.55);
    expect(estimativaDominio({ respondidas: 10, acertos: 3, sessoes: 1 }, "avancado")).toBe(0.3);
  });
});
