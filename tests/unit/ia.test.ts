import { describe, expect, it, vi, afterEach } from "vitest";
import { criarGemini } from "@/lib/ia/gemini";
import { criarIaSimulada } from "@/lib/ia/simulado";
import { IaIndisponivel } from "@/lib/ia/tipos";
import {
  nivelDoDominio, pedidoExplicacaoErro, pedidoQuestoes, pedidoRecuperacao, validarExplicacaoErro, validarMaterial, validarQuestoes,
} from "@/lib/ia/prompts";

const pedido = { sistema: "s", usuario: "u", schema: { type: "object" } };
const resposta = (status: number, corpo: unknown) =>
  new Response(typeof corpo === "string" ? corpo : JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
const ok = (texto: string) =>
  resposta(200, { candidates: [{ content: { parts: [{ text: "pensando", thought: true }, { text: texto }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, thoughtsTokenCount: 2 } });

describe("provedor Gemini (fetch simulado, sem rede)", () => {
  it("envia a chave só no cabeçalho, pede JSON e ignora partes de raciocínio", async () => {
    const fetcher = vi.fn(async () => ok('{"a":1}'));
    const ia = criarGemini("CHAVE-TESTE", "gemini-3.5-flash-lite", fetcher as unknown as typeof fetch, async () => {});
    const r = await ia.gerarJSON(pedido);
    expect(r).toEqual({ texto: '{"a":1}', tokensEntrada: 10, tokensSaida: 7 });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent");
    expect(url).not.toContain("CHAVE-TESTE");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("CHAVE-TESTE");
    const corpo = JSON.parse(String(init.body));
    expect(corpo.generationConfig.responseMimeType).toBe("application/json");
    expect(corpo.generationConfig.responseJsonSchema).toEqual({ type: "object" });
    expect(corpo.systemInstruction.parts[0].text).toBe("s");
  });

  it("tenta de novo em 429 e 5xx (no máximo 3 vezes) com espera crescente", async () => {
    const esperas: number[] = [];
    const fetcher = vi.fn().mockResolvedValueOnce(resposta(429, "{}")).mockResolvedValueOnce(resposta(503, "{}")).mockResolvedValueOnce(ok("{}"));
    const ia = criarGemini("k", "m", fetcher as unknown as typeof fetch, async (ms) => void esperas.push(ms));
    await expect(ia.gerarJSON(pedido)).resolves.toMatchObject({ texto: "{}" });
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(esperas).toEqual([1500, 3000]);
  });

  it("desiste após 3 falhas temporárias com mensagem clara", async () => {
    const fetcher = vi.fn(async () => resposta(429, "{}"));
    const ia = criarGemini("k", "m", fetcher as unknown as typeof fetch, async () => {});
    const e = await ia.gerarJSON(pedido).catch((x) => x);
    expect(e).toBeInstanceOf(IaIndisponivel);
    expect(e.temporario).toBe(true);
    expect(e.message).toMatch(/limite gratuito/);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("chave recusada e modelo inexistente não são repetidos", async () => {
    for (const [status, corpo, msg] of [
      [400, '{"error":{"message":"API key not valid"}}', /chave/],
      [403, "{}", /chave/],
      [404, "{}", /modelo/],
    ] as const) {
      const fetcher = vi.fn(async () => resposta(status, corpo));
      const ia = criarGemini("k", "m", fetcher as unknown as typeof fetch, async () => {});
      const e = await ia.gerarJSON(pedido).catch((x) => x);
      expect(e).toBeInstanceOf(IaIndisponivel);
      expect(e.temporario).toBe(false);
      expect(e.message).toMatch(msg);
      expect(fetcher).toHaveBeenCalledTimes(1);
    }
  });

  it("conteúdo bloqueado vira erro definitivo", async () => {
    const fetcher = vi.fn(async () => resposta(200, { promptFeedback: { blockReason: "SAFETY" } }));
    const ia = criarGemini("k", "m", fetcher as unknown as typeof fetch, async () => {});
    await expect(ia.gerarJSON(pedido)).rejects.toThrow(/recusou/);
  });
});

describe("configuração do provedor", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });
  const carregar = async () => (await import("@/lib/ia/config")).obterProvedorIA();

  it("sem chave: IA desligada (o resto do sistema funciona)", async () => {
    vi.stubEnv("IA_PROVEDOR", "");
    vi.stubEnv("GEMINI_API_KEY", "");
    expect(await carregar()).toBeNull();
  });
  it("com chave: Gemini com modelo gratuito padrão", async () => {
    vi.stubEnv("IA_PROVEDOR", "");
    vi.stubEnv("GEMINI_API_KEY", "abc");
    vi.stubEnv("GEMINI_MODEL", "");
    expect(await carregar()).toMatchObject({ nome: "gemini", modelo: "gemini-3.5-flash-lite" });
  });
  it("simulado só funciona com banco local", async () => {
    vi.stubEnv("IA_PROVEDOR", "simulado");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    expect(await carregar()).toMatchObject({ nome: "simulado" });
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
    expect(await carregar()).toBeNull();
  });
});

const alts = (p = "") => ["A", "B", "C", "D", "E"].map((l) => ({ letra: l, texto: `Opção ${l}${p}` }));
const questao = (extra: Record<string, unknown> = {}) => ({
  enunciado: "Sobre o assunto estudado, assinale a alternativa correta.", alternativas: alts(), gabarito: "B", resolucao: "Porque sim.", dificuldade: 2, ...extra,
});

describe("validação das questões geradas", () => {
  it("aceita questão bem formada e normaliza o gabarito", () => {
    const r = validarQuestoes({ questoes: [questao({ gabarito: " b " })] }, "multipla_escolha");
    expect(r).toHaveLength(1);
    expect(r[0].gabarito).toBe("B");
  });
  it("descarta questões sem 5 alternativas, com gabarito fora, repetidas ou curtas", () => {
    const r = validarQuestoes(
      {
        questoes: [
          questao({ alternativas: alts().slice(0, 4) }),
          questao({ gabarito: "F" }),
          questao({ alternativas: alts().map((a) => ({ ...a, texto: "igual" })) }),
          questao({ enunciado: "curta" }),
          questao({ resolucao: "" }),
          questao(),
          questao(),
        ],
      },
      "multipla_escolha",
    );
    expect(r).toHaveLength(1);
  });
  it("certo/errado exige gabarito C ou E", () => {
    const base = { enunciado: "A afirmação sobre o assunto estudado está correta.", alternativas: [], resolucao: "x", dificuldade: 9 };
    const r = validarQuestoes({ questoes: [{ ...base, gabarito: "C" }, { ...base, enunciado: base.enunciado + " (2)", gabarito: "A" }] }, "certo_errado");
    expect(r).toEqual([{ ...base, gabarito: "C", dificuldade: 5 }]);
  });
  it("resposta sem lista devolve vazio", () => {
    expect(validarQuestoes(null, "multipla_escolha")).toEqual([]);
    expect(validarQuestoes({ questoes: "x" }, "multipla_escolha")).toEqual([]);
  });
});

describe("validação do professor e dos materiais", () => {
  const exp = { tipo_erro: "pegadinha", explicacao_simples: "a", exemplo: "b", passo_a_passo: ["1", "", 3], por_que_errada: "c", por_que_correta: "d" };
  it("explicação do erro", () => {
    expect(validarExplicacaoErro(exp)).toMatchObject({ tipo_erro: "pegadinha", passo_a_passo: ["1"] });
    expect(validarExplicacaoErro({ ...exp, tipo_erro: "outro" })).toBeNull();
    expect(validarExplicacaoErro({ ...exp, por_que_correta: "" })).toBeNull();
  });
  it("material exige título, explicação e resumo", () => {
    const m = { titulo: "t", explicacao: "e", exemplos: [{ situacao: "s", resolucao: "r" }, { situacao: "" }], resumo: ["x"], erros_comuns: [], dicas_prova: ["d"] };
    expect(validarMaterial(m)).toMatchObject({ exemplos: [{ situacao: "s", resolucao: "r" }] });
    expect(validarMaterial({ ...m, resumo: [] })).toBeNull();
    expect(validarMaterial({})).toBeNull();
  });
});

describe("pedidos à IA", () => {
  it("nível pelo domínio", () => {
    expect([nivelDoDominio(0.2), nivelDoDominio(0.5), nivelDoDominio(0.9)]).toEqual(["iniciante", "intermediario", "avancado"]);
  });
  it("pedido de questões não leva dados pessoais e pede questões inéditas", () => {
    const p = pedidoQuestoes({ disciplina: "Português", assunto: "Crase", banca: "FGV", tipo: "multipla_escolha", nivel: "iniciante", quantidade: 10 });
    expect(p.usuario).toMatch(/INÉDITAS/);
    expect(p.usuario).toMatch(/sem copiar questões reais/);
    expect(p.sistema).toMatch(/Nunca afirme que uma questão foi aplicada em prova real/);
  });
  it("textos longos são cortados", () => {
    const p = pedidoExplicacaoErro({ disciplina: "D", assunto: "A", enunciado: "x".repeat(10000), alternativas: [], gabarito: "C", resposta: "E", nivel: "avancado" });
    expect(p.usuario.length).toBeLessThan(4000);
    const r = pedidoRecuperacao({ disciplina: "D", assunto: "A", nivel: "iniciante", erros: Array.from({ length: 10 }, () => ({ enunciado: "y".repeat(900), resposta: "A", gabarito: "B" })) });
    expect(r.usuario.match(/Respondeu/g)).toHaveLength(6);
  });
});

describe("IA simulada (testes)", () => {
  it("gera 10 questões válidas, marcadas como [SIMULADO]", async () => {
    const ia = criarIaSimulada();
    for (const tipo of ["multipla_escolha", "certo_errado"] as const) {
      const p = pedidoQuestoes({ disciplina: "D", assunto: "Crase", banca: null, tipo, nivel: "iniciante", quantidade: 10 });
      const r = await ia.gerarJSON(p);
      const qs = validarQuestoes(JSON.parse(r.texto), tipo);
      expect(qs).toHaveLength(10);
      expect(qs.every((q) => q.enunciado.startsWith("[SIMULADO]"))).toBe(true);
    }
  });
});
