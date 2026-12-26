import { describe, expect, it, vi } from "vitest";
import { criarBrave } from "@/lib/busca/brave";
import { criarTavily } from "@/lib/busca/tavily";
import { classificarResultados, consultasAutomaticas } from "@/lib/busca/consultas";
import { BuscaIndisponivel } from "@/lib/busca/tipos";
import { ipPrivado } from "@/lib/busca/baixar-pdf";

const resposta = (status: number, corpo: unknown = {}) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
const semEspera = async () => {};

describe("provedor de busca (Brave) com chamadas simuladas", () => {
  it("envia a chave no cabeçalho e devolve resultados limpos", async () => {
    const f = vi.fn().mockResolvedValue(
      resposta(200, { web: { results: [{ title: "Prova <b>2024</b>", url: "https://x.gov.br/p.pdf", description: "gabarito" }] } }),
    );
    const r = await criarBrave("CHAVE", f, semEspera).buscar("consulta", 10);
    expect(r).toEqual([{ titulo: "Prova 2024", url: "https://x.gov.br/p.pdf", trecho: "gabarito" }]);
    const [url, init] = f.mock.calls[0];
    expect(String(url)).toContain("q=consulta");
    expect(init.headers["X-Subscription-Token"]).toBe("CHAVE");
  });

  it("tenta de novo no máximo 3 vezes em erro temporário e depois desiste", async () => {
    const f = vi.fn().mockResolvedValue(resposta(429));
    await expect(criarBrave("k", f, semEspera).buscar("q", 5)).rejects.toMatchObject({ temporario: true });
    expect(f).toHaveBeenCalledTimes(3);
  });

  it("recupera após uma falha de rede", async () => {
    const f = vi.fn().mockRejectedValueOnce(new Error("rede")).mockResolvedValue(resposta(200, { web: { results: [] } }));
    expect(await criarBrave("k", f, semEspera).buscar("q", 5)).toEqual([]);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("chave recusada não insiste", async () => {
    const f = vi.fn().mockResolvedValue(resposta(401));
    const erro = await criarBrave("k", f, semEspera).buscar("q", 5).catch((e) => e);
    expect(erro).toBeInstanceOf(BuscaIndisponivel);
    expect(erro.temporario).toBe(false);
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("provedor de busca (Tavily, gratuito) com chamadas simuladas", () => {
  it("envia a chave como Bearer, pede no máximo 20 resultados e devolve resultados", async () => {
    const f = vi.fn().mockResolvedValue(resposta(200, { results: [{ title: "Prova 2024", url: "https://x.gov.br/p.pdf", content: "gabarito", score: 0.9 }] }));
    const r = await criarTavily("tvly-CHAVE", f, semEspera).buscar("consulta", 50);
    expect(r).toEqual([{ titulo: "Prova 2024", url: "https://x.gov.br/p.pdf", trecho: "gabarito" }]);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://api.tavily.com/search");
    expect(init.headers.Authorization).toBe("Bearer tvly-CHAVE");
    const corpo = JSON.parse(init.body);
    expect(corpo).toMatchObject({ query: "consulta", max_results: 20, search_depth: "basic" });
  });
  it("cota do mês esgotada não insiste e explica", async () => {
    const f = vi.fn().mockResolvedValue(resposta(432));
    const erro = await criarTavily("k", f, semEspera).buscar("q", 5).catch((e) => e);
    expect(erro.temporario).toBe(false);
    expect(erro.message).toContain("cota gratuita");
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("tenta no máximo 3 vezes em erro temporário", async () => {
    const f = vi.fn().mockResolvedValue(resposta(503));
    await expect(criarTavily("k", f, semEspera).buscar("q", 5)).rejects.toMatchObject({ temporario: true });
    expect(f).toHaveBeenCalledTimes(3);
  });
});

describe("consultas e fontes", () => {
  it("monta no máximo 3 consultas", () => {
    const c = consultasAutomaticas("BNB", null);
    expect(c).toHaveLength(3);
    expect(c[0]).toMatchObject({ bancas: true, texto: expect.stringContaining("concurso BNB prova") });
    expect(consultasAutomaticas("BNB", "Analista")[0].texto).toContain("BNB Analista");
  });

  it("classifica confiabilidade, descarta sites pagos e links que não são de prova", () => {
    const r = classificarResultados(
      [
        { titulo: "Notícia sobre o concurso", url: "https://jornal.com/noticia", trecho: "inscrições abertas" },
        { titulo: "Questões de Português", url: "https://www.qconcursos.com/questoes", trecho: "prova" },
        { titulo: "Prova 2023 Técnico", url: "https://pciconcursos.com.br/provas/x", trecho: "caderno" },
        { titulo: "Caderno de prova FCC 2022", url: "https://www.concursosfcc.com.br/prova.pdf", trecho: "gabarito" },
        { titulo: "Gabarito oficial", url: "https://www.tre-sp.jus.br/gabarito-2021.pdf", trecho: "prova objetiva" },
        { titulo: "Prova 2023 Técnico", url: "https://pciconcursos.com.br/provas/x", trecho: "duplicada" },
      ],
      2027,
    );
    expect(r.map((x) => [x.dominio, x.tipo, x.confiabilidade, x.ehPdf, x.ano])).toEqual([
      ["concursosfcc.com.br", "site_banca", 5, true, 2022],
      ["tre-sp.jus.br", "site_orgao", 4, true, 2021],
      ["pciconcursos.com.br", "repositorio_publico", 3, false, 2023],
    ]);
  });
});

describe("proteção do download de PDFs por link", () => {
  it.each(["127.0.0.1", "10.1.2.3", "192.168.0.1", "172.20.0.1", "169.254.169.254", "::1", "fd00::1", "::ffff:10.0.0.1", "0.0.0.0"])(
    "bloqueia endereço interno %s",
    (ip) => expect(ipPrivado(ip)).toBe(true),
  );
  it("permite endereço público", () => expect(ipPrivado("200.152.38.1")).toBe(false));
});
