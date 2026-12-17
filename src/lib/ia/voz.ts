import { IaIndisponivel } from "./tipos";

export type Fala = { quem: "professor" | "aluno"; texto: string };
export type AudioGerado = { audio: Uint8Array; mime: string; tokensEntrada: number | null; tokensSaida: number | null };

export interface ProvedorVoz {
  nome: string;
  modelo: string;
  gerarDialogo(falas: Fala[]): Promise<AudioGerado>;
}

export const VOZES = { professor: process.env.GEMINI_VOZ_PROFESSOR?.trim() || "Charon", aluno: process.env.GEMINI_VOZ_ALUNO?.trim() || "Leda" };
const ESTILO = { professor: "professor brasileiro paciente, didático e calmo", aluno: "estudante curioso e simpático" };
const ROTULO = { professor: "Professor", aluno: "Aluno" };
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

type RespostaInteracao = {
  steps?: { type?: string; content?: { type?: string; data?: string; mime_type?: string }[] }[];
  usage?: { total_input_tokens?: number; total_output_tokens?: number };
};

/** Extrai o áudio (base64) da resposta REST da Interactions API. */
export function extrairAudio(d: RespostaInteracao): { dados: string; mime: string } | null {
  for (const s of d.steps ?? []) for (const c of s.content ?? []) if (c.type === "audio" && c.data) return { dados: c.data, mime: c.mime_type ?? "audio/wav" };
  return null;
}

/**
 * Gemini TTS com duas vozes (Interactions API, modelo TTS do plano gratuito).
 * store=false: a conversa não fica guardada no Google. O serviço devolve WAV 24 kHz (o pedido de outro
 * formato é recusado com erro 400); aqui ele é convertido para 16 kHz para ocupar menos espaço.
 */
export function criarGeminiVoz(chave: string, modelo: string, fetcher: typeof fetch = fetch, esperar = espera): ProvedorVoz {
  return {
    nome: "gemini-tts",
    modelo,
    async gerarDialogo(falas) {
      const corpo = JSON.stringify({
        model: modelo,
        store: false,
        input: [
          {
            type: "user_input",
            content: falas.map((f) => ({
              type: "text",
              text: f.texto,
              annotations: [{ type: "speech_metadata", speaker: ROTULO[f.quem], style: ESTILO[f.quem] }],
            })),
          },
        ],
        response_format: { type: "audio" },
        generation_config: {
          speech_config: { speakers: [{ speaker: ROTULO.professor, voice: VOZES.professor }, { speaker: ROTULO.aluno, voice: VOZES.aluno }] },
        },
      });
      let ultimo: IaIndisponivel | null = null;
      for (let t = 0; t < 3; t++) {
        if (t > 0) await esperar(2000 * 2 ** (t - 1));
        let r: Response;
        try {
          r = await fetcher("https://generativelanguage.googleapis.com/v1beta/interactions", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": chave },
            body: corpo,
            signal: AbortSignal.timeout(120_000),
          });
        } catch {
          ultimo = new IaIndisponivel("O serviço de voz não respondeu.", true);
          continue;
        }
        if (r.status === 401 || r.status === 403 || (r.status === 400 && /API key/i.test(await r.clone().text().catch(() => ""))))
          throw new IaIndisponivel("A chave do serviço de voz foi recusada. Verifique a configuração.", false);
        if (r.status === 404) throw new IaIndisponivel(`O modelo de voz "${modelo}" não está disponível. Verifique GEMINI_TTS_MODEL.`, false);
        if (r.status === 429) {
          ultimo = new IaIndisponivel("O limite gratuito do serviço de voz foi atingido por agora. Tente mais tarde.", true);
          continue;
        }
        if (r.status >= 500) {
          ultimo = new IaIndisponivel("O serviço de voz está instável no momento.", true);
          continue;
        }
        if (!r.ok) {
          // Mensagem do Google (nunca contém a chave), para saber o motivo nos registros
          const txt = await r.text().catch(() => "");
          const motivo = (txt.match(/"message":\s*"([^"]{0,200})/)?.[1] ?? "").trim();
          console.error("voz: erro", r.status, motivo);
          throw new IaIndisponivel(`O serviço de voz respondeu com erro ${r.status}${motivo ? ` (${motivo})` : ""}.`, false);
        }
        const d = (await r.json()) as RespostaInteracao;
        const a = extrairAudio(d);
        if (!a) throw new IaIndisponivel("O serviço de voz não devolveu áudio.", false);
        const bruto = Uint8Array.from(Buffer.from(a.dados, "base64"));
        return {
          audio: reamostrarWav(bruto, 16000) ?? bruto,
          mime: a.mime.startsWith("audio/wav") ? "audio/wav" : a.mime,
          tokensEntrada: d.usage?.total_input_tokens ?? null,
          tokensSaida: d.usage?.total_output_tokens ?? null,
        };
      }
      throw ultimo ?? new IaIndisponivel("Falha no serviço de voz.", true);
    },
  };
}

/**
 * Converte um WAV PCM 16 bits mono para outra taxa (interpolação linear).
 * Devolve null se o arquivo não for desse tipo (aí o original é guardado como veio).
 */
export function reamostrarWav(bytes: Uint8Array, taxaNova: number): Uint8Array | null {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (b.length < 44 || b.toString("ascii", 0, 4) !== "RIFF" || b.toString("ascii", 8, 12) !== "WAVE") return null;
  let pos = 12;
  let fmt: { canais: number; taxa: number; bits: number; formato: number } | null = null;
  while (pos + 8 <= b.length) {
    const id = b.toString("ascii", pos, pos + 4);
    const tam = b.readUInt32LE(pos + 4);
    if (id === "fmt ") fmt = { formato: b.readUInt16LE(pos + 8), canais: b.readUInt16LE(pos + 10), taxa: b.readUInt32LE(pos + 12), bits: b.readUInt16LE(pos + 22) };
    if (id === "data") {
      if (!fmt || fmt.formato !== 1 || fmt.canais !== 1 || fmt.bits !== 16) return null;
      if (fmt.taxa === taxaNova) return bytes;
      const n = Math.floor(Math.min(tam, b.length - pos - 8) / 2);
      const inicio = pos + 8;
      const m = Math.floor((n * taxaNova) / fmt.taxa);
      const out = Buffer.alloc(44 + m * 2);
      out.write("RIFF", 0); out.writeUInt32LE(36 + m * 2, 4); out.write("WAVE", 8); out.write("fmt ", 12);
      out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(taxaNova, 24);
      out.writeUInt32LE(taxaNova * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write("data", 36); out.writeUInt32LE(m * 2, 40);
      const passo = fmt.taxa / taxaNova;
      for (let i = 0; i < m; i++) {
        const x = i * passo;
        const j = Math.floor(x);
        const f = x - j;
        const a = b.readInt16LE(inicio + j * 2);
        const c = j + 1 < n ? b.readInt16LE(inicio + (j + 1) * 2) : a;
        out.writeInt16LE(Math.round(a + (c - a) * f), 44 + i * 2);
      }
      return new Uint8Array(out);
    }
    pos += 8 + tam + (tam % 2);
  }
  return null;
}

/** WAV PCM 16 bits mono de silêncio (usado só pela voz simulada dos testes). */
export function wavSilencio(segundos: number, taxa = 16000): Uint8Array {
  const amostras = Math.round(segundos * taxa);
  const b = Buffer.alloc(44 + amostras * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + amostras * 2, 4); b.write("WAVE", 8); b.write("fmt ", 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(taxa, 24);
  b.writeUInt32LE(taxa * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(amostras * 2, 40);
  return new Uint8Array(b);
}

/** Duração de um WAV PCM pelo cabeçalho (null se não for um WAV reconhecível). */
export function duracaoWav(bytes: Uint8Array): number | null {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (b.length < 44 || b.toString("ascii", 0, 4) !== "RIFF" || b.toString("ascii", 8, 12) !== "WAVE") return null;
  const bytesPorSegundo = b.readUInt32LE(28);
  // procura o bloco "data"
  let pos = 12;
  while (pos + 8 <= b.length) {
    const id = b.toString("ascii", pos, pos + 4);
    const tam = b.readUInt32LE(pos + 4);
    if (id === "data") return bytesPorSegundo ? Math.round(Math.min(tam, b.length - pos - 8) / bytesPorSegundo) : null;
    pos += 8 + tam;
  }
  return null;
}

export function criarVozSimulada(): ProvedorVoz {
  return {
    nome: "voz-simulada",
    modelo: "simulado-tts",
    async gerarDialogo(falas) {
      return { audio: wavSilencio(Math.min(3, falas.length * 0.2)), mime: "audio/wav", tokensEntrada: 10, tokensSaida: 10 };
    },
  };
}
