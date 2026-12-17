import { IaIndisponivel, type ProvedorIA } from "./tipos";

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

type RespostaGemini = {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  promptFeedback?: { blockReason?: string };
};

/**
 * Gemini API (generateContent) com saída JSON estruturada.
 * Chave no cabeçalho x-goog-api-key, só no servidor. Até 3 tentativas com espera progressiva.
 */
export function criarGemini(chave: string, modelo: string, fetcher: typeof fetch = fetch, esperar = espera): ProvedorIA {
  return {
    nome: "gemini",
    modelo,
    custoPorMilhao: { entrada: 0, saida: 0 }, // plano gratuito; os tokens continuam registrados
    async gerarJSON({ sistema, usuario, schema, maxTokens = 4096 }) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`;
      const corpo = JSON.stringify({
        systemInstruction: { parts: [{ text: sistema }] },
        contents: [{ role: "user", parts: [{ text: usuario }] }],
        generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema, maxOutputTokens: maxTokens },
      });
      let ultimo: IaIndisponivel | null = null;
      for (let tentativa = 0; tentativa < 3; tentativa++) {
        if (tentativa > 0) await esperar(1500 * 2 ** (tentativa - 1));
        let resp: Response;
        try {
          resp = await fetcher(url, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": chave },
            body: corpo,
            signal: AbortSignal.timeout(60_000),
          });
        } catch {
          ultimo = new IaIndisponivel("O serviço de IA não respondeu.", true);
          continue;
        }
        if (resp.status === 400 || resp.status === 401 || resp.status === 403) {
          const txt = await resp.text().catch(() => "");
          // Motivo dado pelo Google (ex.: API_KEY_INVALID, SERVICE_DISABLED); nunca contém a chave
          const motivo = txt.match(/"reason":\s*"([A-Z_]+)"/)?.[1] ?? txt.match(/"status":\s*"([A-Z_]+)"/)?.[1] ?? String(resp.status);
          if (/API key/i.test(txt) || resp.status !== 400)
            throw new IaIndisponivel(`A chave do serviço de IA foi recusada (${motivo}). Verifique a configuração.`, false);
          throw new IaIndisponivel(`O pedido ao serviço de IA foi recusado (${motivo}).`, false);
        }
        if (resp.status === 404) throw new IaIndisponivel(`O modelo de IA "${modelo}" não está disponível. Verifique GEMINI_MODEL.`, false);
        if (resp.status === 429) {
          ultimo = new IaIndisponivel("O limite gratuito do serviço de IA foi atingido por agora. Tente mais tarde.", true);
          continue;
        }
        if (resp.status >= 500) {
          ultimo = new IaIndisponivel("O serviço de IA está instável no momento.", true);
          continue;
        }
        if (!resp.ok) throw new IaIndisponivel(`O serviço de IA respondeu com erro ${resp.status}.`, false);
        const dados = (await resp.json()) as RespostaGemini;
        if (dados.promptFeedback?.blockReason) throw new IaIndisponivel("O serviço de IA recusou o conteúdo deste pedido.", false);
        const texto = (dados.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
        if (!texto) {
          ultimo = new IaIndisponivel("O serviço de IA devolveu uma resposta vazia.", true);
          continue;
        }
        const u = dados.usageMetadata;
        return {
          texto,
          tokensEntrada: u?.promptTokenCount ?? null,
          tokensSaida: u ? (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) : null,
        };
      }
      throw ultimo ?? new IaIndisponivel("Falha no serviço de IA.", true);
    },
  };
}
