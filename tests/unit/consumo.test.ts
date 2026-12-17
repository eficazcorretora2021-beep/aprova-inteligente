import { describe, expect, it } from "vitest";
import { limiteCustoMes, resumirConsumo, type LinhaUso } from "@/lib/consumo/resumo";

const l = (x: Partial<LinhaUso>): LinhaUso => ({
  operacao: "explicar_erro", provedor: "gemini", modelo: "m1", tokens_entrada: null, tokens_saida: null,
  custo_estimado_usd: null, reaproveitado_cache: false, duracao_ms: null, erro: null, ...x,
});

describe("resumo de consumo", () => {
  it("vazio", () => {
    const r = resumirConsumo([]);
    expect(r.total.chamadas).toBe(0);
    expect(r.reaproveitamento).toBeNull();
    expect(r.total.custoUsd).toBeNull();
  });

  it("soma por operação e modelo, conta cache e erros", () => {
    const r = resumirConsumo([
      l({ tokens_entrada: 100, tokens_saida: 50, custo_estimado_usd: "0.001", duracao_ms: 1000 }),
      l({ reaproveitado_cache: true, custo_estimado_usd: 0 }),
      l({ operacao: "busca_youtube", provedor: "youtube", modelo: null, erro: "falhou" }),
      l({ duracao_ms: 3000, tokens_entrada: 10 }),
    ]);
    expect(r.total).toMatchObject({ chamadas: 4, novas: 3, reaproveitadas: 1, erros: 1, tokensEntrada: 110, tokensSaida: 50 });
    expect(r.reaproveitamento).toBe(25);
    expect(r.porOperacao[0]).toMatchObject({ chave: "explicar_erro", chamadas: 3, custoUsd: 0.001, duracaoMediaMs: 2000 });
    expect(r.porOperacao[1]).toMatchObject({ chave: "busca_youtube", custoUsd: null, erros: 1 });
    // Sem modelo (YouTube) não entra no agrupamento por modelo
    expect(r.porModelo).toHaveLength(1);
    expect(r.porModelo[0].chave).toBe("gemini · m1");
  });

  it("custo nunca é inventado quando o provedor não informa", () => {
    expect(resumirConsumo([l({}), l({})]).total.custoUsd).toBeNull();
  });

  it("limite de custo do mês", () => {
    expect(limiteCustoMes(0, 2)).toBeNull();
    expect(limiteCustoMes(1.99, 2)).toBeNull();
    expect(limiteCustoMes(2, 2)).toMatch(/limite de custo do mês/);
    expect(limiteCustoMes(5, null)).toBeNull();
  });
});
