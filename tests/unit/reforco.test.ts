import { describe, expect, it, vi } from "vitest";
import { criarYoutube, duracaoEmSegundos } from "@/lib/youtube/api";
import { YoutubeIndisponivel, type VideoYoutube } from "@/lib/youtube/tipos";
import { consultaYoutube, dadosVencidos, escolherAulas, motivoRecomendacao, nivelDoTitulo } from "@/lib/youtube/recomendar";
import { criarGeminiVoz, duracaoWav, extrairAudio, reamostrarWav, wavSilencio } from "@/lib/ia/voz";
import { IaIndisponivel } from "@/lib/ia/tipos";
import { criarIaSimulada } from "@/lib/ia/simulado";
import { pedidoMapaMental, pedidoRoteiroAudio, validarMapaMental, validarRoteiro, MAX_CARACTERES_ROTEIRO } from "@/lib/ia/prompts-reforco";

const json = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });

describe("YouTube Data API (fetch simulado, sem rede)", () => {
  it("converte a duração ISO 8601", () => {
    expect(duracaoEmSegundos("PT1H2M3S")).toBe(3723);
    expect(duracaoEmSegundos("PT15M")).toBe(900);
    expect(duracaoEmSegundos("P0D")).toBeNull();
    expect(duracaoEmSegundos(undefined)).toBeNull();
  });

  it("pesquisa com a chave no cabeçalho e lê os IDs", async () => {
    const fetcher = vi.fn(async () => json(200, { items: [{ id: { videoId: "abc123XYZ_-" } }, { id: { videoId: "abc123XYZ_-" } }, { id: { channelId: "x" } }, { id: { videoId: "<script>" } }] }));
    const yt = criarYoutube("CHAVE-YT", fetcher as unknown as typeof fetch, async () => {});
    expect(await yt.buscar("porcentagem matemática aula para concurso")).toEqual(["abc123XYZ_-"]);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("https://www.googleapis.com/youtube/v3/search?");
    expect(url).toContain("type=video");
    expect(url).toContain("regionCode=BR");
    expect(url).not.toContain("CHAVE-YT");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("CHAVE-YT");
  });

  it("detalhes: título, canal, duração, se é público e se pode ser incorporado", async () => {
    const fetcher = vi.fn(async () =>
      json(200, {
        items: [
          { id: "v1abcdef", snippet: { title: "Aula", channelId: "UC1", channelTitle: "Canal", publishedAt: "2025-01-01T00:00:00Z", liveBroadcastContent: "none" }, contentDetails: { duration: "PT20M" }, status: { embeddable: true, privacyStatus: "public" } },
          { id: "v2abcdef", snippet: { title: "Ao vivo", channelId: "UC2", liveBroadcastContent: "live" }, contentDetails: { duration: "P0D" }, status: { embeddable: false, privacyStatus: "unlisted" } },
          { id: "v3abcdef", snippet: {} },
        ],
      }),
    );
    const yt = criarYoutube("k", fetcher as unknown as typeof fetch, async () => {});
    const v = await yt.detalhes(["v1abcdef", "v2abcdef", "v3abcdef"]);
    expect(v).toEqual([
      { id: "v1abcdef", titulo: "Aula", canalId: "UC1", canalNome: "Canal", publicadoEm: "2025-01-01T00:00:00Z", duracaoSegundos: 1200, incorporavel: true, publico: true, aoVivo: false },
      { id: "v2abcdef", titulo: "Ao vivo", canalId: "UC2", canalNome: "", publicadoEm: null, duracaoSegundos: null, incorporavel: false, publico: false, aoVivo: true },
    ]);
    expect(await yt.detalhes([])).toEqual([]);
  });

  it("cota esgotada e chave recusada não são repetidas; instabilidade é repetida até 3 vezes", async () => {
    for (const [status, corpo, msg] of [[403, { error: { errors: [{ reason: "quotaExceeded" }] } }, /cota/], [400, { error: { message: "API key not valid" } }, /chave/]] as const) {
      const f = vi.fn(async () => json(status, corpo));
      const e = await criarYoutube("k", f as unknown as typeof fetch, async () => {}).buscar("x").catch((x) => x);
      expect(e).toBeInstanceOf(YoutubeIndisponivel);
      expect(e.message).toMatch(msg);
      expect(f).toHaveBeenCalledTimes(1);
    }
    const f = vi.fn(async () => json(503, {}));
    await expect(criarYoutube("k", f as unknown as typeof fetch, async () => {}).buscar("x")).rejects.toThrow(/instável/);
    expect(f).toHaveBeenCalledTimes(3);
  });
});

const video = (id: string, titulo: string, extra: Partial<VideoYoutube> = {}): VideoYoutube => ({
  id, titulo, canalId: "UC", canalNome: "Canal", publicadoEm: null, duracaoSegundos: 1200, incorporavel: true, publico: true, aoVivo: false, ...extra,
});

describe("escolha das aulas (regras, sem IA)", () => {
  it("só aulas do assunto exato, públicas, fora de transmissão ao vivo e com duração razoável", () => {
    const lista = [
      video("a1", "Porcentagem do zero para concursos"),
      video("a2", "Porcentagem: exercícios", { publico: false }),
      video("a3", "Porcentagem ao vivo", { aoVivo: true }),
      video("a4", "Porcentagem em 1 minuto", { duracaoSegundos: 60 }),
      video("a5", "Porcentagem curso completo 10 horas", { duracaoSegundos: 36000 }),
      video("a6", "Equações do primeiro grau"),
      video("a7", "Porcentagem questões FGV"),
    ];
    const r = escolherAulas(lista, "Porcentagem", "intensivo", new Set());
    expect(r.map((v) => v.id)).toEqual(["a1", "a7"]);
  });
  it("não repete aulas já recomendadas e limita a 3", () => {
    const lista = ["b1", "b2", "b3", "b4", "b5"].map((i) => video(i, "Crase aula para concurso"));
    expect(escolherAulas(lista, "Crase", null, new Set(["b1"])).map((v) => v.id)).toEqual(["b2", "b3", "b4"]);
  });
  it("consulta no assunto exato; iniciantes recebem aulas do zero", () => {
    expect(consultaYoutube("Matemática", "Equações do 1º grau", "intensivo")).toBe("Equações do 1º grau Matemática aula para concurso do zero");
    expect(consultaYoutube("Matemática", "Equações", "acompanhar")).not.toMatch(/do zero/);
    expect(nivelDoTitulo("Crase para INICIANTES")).toBe("iniciante");
    expect(nivelDoTitulo("Questões difíceis de crase")).toBe("avancado");
    expect(nivelDoTitulo("Crase")).toBeNull();
  });
  it("motivo mostra o desempenho real e avisa quando a amostra é pequena", () => {
    expect(motivoRecomendacao({ respondidas: 20, acertos: 6 }, "Porcentagem", "intensivo")).toBe('Você acertou 6 de 20 questões (30%) em "Porcentagem": reforço intensivo recomendado.');
    expect(motivoRecomendacao({ respondidas: 5, acertos: 2 }, "Crase", "complementar")).toMatch(/poucas respostas/);
    expect(motivoRecomendacao({ respondidas: 0, acertos: 0 }, "Crase", null)).toMatch(/Pedido por você/);
  });
  it("dados do YouTube vencem em 30 dias", () => {
    const agora = new Date("2026-12-16T12:00:00Z");
    expect(dadosVencidos("2026-12-01T12:00:00Z", agora)).toBe(false);
    expect(dadosVencidos("2026-11-10T12:00:00Z", agora)).toBe(true);
    expect(dadosVencidos(null, agora)).toBe(true);
  });
});

describe("mapa mental e roteiro do áudio", () => {
  it("valida o mapa e descarta relações para ramos inexistentes", () => {
    const m = validarMapaMental({
      titulo: "Crase", conceito_central: "Fusão de a + a",
      ramos: [{ titulo: "Regras", tipo: "regra", itens: ["Antes de palavra feminina", ""] }, { titulo: "Exceções", tipo: "outro", itens: ["Antes de verbo"] }, { titulo: "Vazio", tipo: "dica", itens: [] }],
      relacoes: [{ de: "Regras", para: "Exceções", descricao: "x" }, { de: "Regras", para: "Inexistente", descricao: "y" }],
    });
    expect(m?.ramos.map((r) => [r.titulo, r.tipo, r.itens.length])).toEqual([["Regras", "regra", 1], ["Exceções", "conceito", 1]]);
    expect(m?.relacoes).toHaveLength(1);
    expect(validarMapaMental({ titulo: "x", conceito_central: "y", ramos: [] })).toBeNull();
  });
  it("roteiro precisa das duas vozes e é cortado no tamanho máximo", () => {
    const f = (quem: string, n = 50) => ({ quem, texto: "a".repeat(n) });
    expect(validarRoteiro({ titulo: "t", falas: [f("professor"), f("professor"), f("professor"), f("professor")] })).toBeNull();
    const longo = validarRoteiro({ titulo: "t", falas: Array.from({ length: 20 }, (_, i) => f(i % 2 ? "aluno" : "professor", 500)) });
    expect(longo!.falas.reduce((t, x) => t + x.texto.length, 0)).toBeLessThanOrEqual(MAX_CARACTERES_ROTEIRO);
    expect(validarRoteiro({ titulo: "t", falas: [f("professor"), f("aluno"), f("narrador"), f("professor"), f("aluno")] })!.falas).toHaveLength(4);
  });
  it("pedidos usam os erros reais e a IA simulada devolve conteúdo válido", async () => {
    const erros = [{ enunciado: "Questão sobre crase", resposta: "A", gabarito: "B", tipoErro: "Pegadinha da banca" }];
    const pm = pedidoMapaMental({ disciplina: "Português", assunto: "Crase", nivel: "iniciante", erros });
    expect(pm.usuario).toMatch(/Marcou A; gabarito B; tipo de erro: Pegadinha da banca/);
    const pr = pedidoRoteiroAudio({ disciplina: "Português", assunto: "Crase", nivel: "iniciante", erros: [] });
    expect(pr.usuario).toMatch(/PROFESSOR e ALUNO/);
    expect(pr.usuario).toMatch(/introdutório/);
    const ia = criarIaSimulada();
    expect(validarMapaMental(JSON.parse((await ia.gerarJSON(pm)).texto))).not.toBeNull();
    expect(validarRoteiro(JSON.parse((await ia.gerarJSON(pr)).texto))).not.toBeNull();
  });
});

describe("voz com duas pessoas (Gemini TTS, fetch simulado)", () => {
  const falas = [{ quem: "professor" as const, texto: "Olá" }, { quem: "aluno" as const, texto: "Oi, professor" }];
  it("pede duas vozes, sem guardar a conversa, e extrai o WAV", async () => {
    const wav = wavSilencio(2, 24000); // o serviço devolve 24 kHz
    const fetcher = vi.fn(async () =>
      json(200, { steps: [{ type: "user_input", content: [] }, { type: "model_output", content: [{ type: "audio", mime_type: "audio/wav", data: Buffer.from(wav).toString("base64") }] }] }),
    );
    const voz = criarGeminiVoz("CHAVE", "gemini-3.8-flash-lite-tts", fetcher as unknown as typeof fetch, async () => {});
    const r = await voz.gerarDialogo(falas);
    expect(duracaoWav(r.audio)).toBe(2);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/interactions");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("CHAVE");
    const corpo = JSON.parse(String(init.body));
    expect(corpo.store).toBe(false);
    // Pedir outro formato (mime_type/sample_rate) faz o serviço recusar com 400
    expect(corpo.response_format).toEqual({ type: "audio" });
    // ...e o áudio é convertido para 16 kHz aqui
    expect(Buffer.from(r.audio).readUInt32LE(24)).toBe(16000);
    expect(r.audio.length).toBe(44 + 2 * 16000 * 2);
    expect(corpo.generation_config.speech_config.speakers).toHaveLength(2);
    expect(corpo.input[0].content.map((c: { annotations: { speaker: string }[] }) => c.annotations[0].speaker)).toEqual(["Professor", "Aluno"]);
  });
  it("sem áudio na resposta ou modelo inexistente: erro claro, sem áudio falso", async () => {
    const semAudio = vi.fn(async () => json(200, { steps: [] }));
    await expect(criarGeminiVoz("k", "m", semAudio as unknown as typeof fetch, async () => {}).gerarDialogo(falas)).rejects.toBeInstanceOf(IaIndisponivel);
    const f404 = vi.fn(async () => json(404, {}));
    await expect(criarGeminiVoz("k", "m", f404 as unknown as typeof fetch, async () => {}).gerarDialogo(falas)).rejects.toThrow(/GEMINI_TTS_MODEL/);
    expect(extrairAudio({})).toBeNull();
    expect(duracaoWav(new Uint8Array(10))).toBeNull();
  });
  it("reamostra mantendo a forma da onda", () => {
    const n = 2400;
    const b = Buffer.from(wavSilencio(n / 24000, 24000));
    for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(10000 * Math.sin((2 * Math.PI * 440 * i) / 24000)), 44 + i * 2);
    const r = Buffer.from(reamostrarWav(new Uint8Array(b), 16000)!);
    expect(r.readUInt32LE(24)).toBe(16000);
    const m = (r.length - 44) / 2;
    expect(m).toBe(1600);
    for (const i of [10, 333, 1000]) expect(Math.abs(r.readInt16LE(44 + i * 2) - 10000 * Math.sin((2 * Math.PI * 440 * i) / 16000))).toBeLessThan(400);
    expect(reamostrarWav(new Uint8Array(10), 16000)).toBeNull();
  });
});

describe("configuração do YouTube", () => {
  it("sem chave fica desligado; simulado só com banco local", async () => {
    vi.resetModules();
    vi.stubEnv("YOUTUBE_PROVEDOR", "");
    vi.stubEnv("YOUTUBE_API_KEY", "");
    expect((await import("@/lib/youtube/config")).obterProvedorYoutube()).toBeNull();
    vi.resetModules();
    vi.stubEnv("YOUTUBE_PROVEDOR", "simulado");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
    expect((await import("@/lib/youtube/config")).obterProvedorYoutube()).toBeNull();
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    expect((await import("@/lib/youtube/config")).obterProvedorYoutube()?.nome).toBe("youtube-simulado");
    vi.unstubAllEnvs();
  });
});
