import { YoutubeIndisponivel, type ProvedorYoutube, type VideoYoutube } from "./tipos";

const BASE = "https://www.googleapis.com/youtube/v3";
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Duração ISO 8601 do YouTube (ex.: PT1H2M3S) em segundos. */
export function duracaoEmSegundos(iso: string | undefined | null): number | null {
  const m = iso?.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m || iso === "P0D") return null;
  const [, d, h, mi, s] = m.map((x) => Number(x ?? 0));
  const total = d * 86400 + h * 3600 + mi * 60 + s;
  return total > 0 ? total : null;
}

type RespostaVideos = {
  items?: {
    id?: string;
    snippet?: { title?: string; channelId?: string; channelTitle?: string; publishedAt?: string; liveBroadcastContent?: string };
    contentDetails?: { duration?: string };
    status?: { embeddable?: boolean; privacyStatus?: string };
  }[];
};

/**
 * YouTube Data API v3 oficial. A chave vai no cabeçalho (fica fora de URLs e logs),
 * só no servidor. Até 3 tentativas em falhas temporárias; cota esgotada não é repetida.
 */
export function criarYoutube(chave: string, fetcher: typeof fetch = fetch, esperar = espera): ProvedorYoutube {
  async function chamar(caminho: string, params: Record<string, string>) {
    const url = `${BASE}/${caminho}?${new URLSearchParams(params)}`;
    let ultimo: YoutubeIndisponivel | null = null;
    for (let t = 0; t < 3; t++) {
      if (t > 0) await esperar(1000 * 2 ** (t - 1));
      let r: Response;
      try {
        r = await fetcher(url, { headers: { "x-goog-api-key": chave, Accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
      } catch {
        ultimo = new YoutubeIndisponivel("O YouTube não respondeu.", true);
        continue;
      }
      if (r.ok) return r.json();
      const corpo = await r.text().catch(() => "");
      if (/quotaExceeded|dailyLimitExceeded|rateLimitExceeded/.test(corpo))
        throw new YoutubeIndisponivel("A cota gratuita diária do YouTube acabou. Tente amanhã.", true);
      if (r.status === 400 || r.status === 401 || r.status === 403)
        throw new YoutubeIndisponivel(
          `A chave do YouTube foi recusada (${r.status} ${corpo.match(/"reason":\s*"([A-Z_]{4,})"/)?.[1] ?? ""}: ${(corpo.match(/"message":\s*"([^"]{0,160})/)?.[1] ?? "").trim()}). Verifique a configuração.`,
          false,
        );
      if (r.status >= 500 || r.status === 429) {
        ultimo = new YoutubeIndisponivel("O YouTube está instável no momento.", true);
        continue;
      }
      throw new YoutubeIndisponivel(`O YouTube respondeu com erro ${r.status}.`, false);
    }
    throw ultimo ?? new YoutubeIndisponivel("Falha ao consultar o YouTube.", true);
  }

  return {
    nome: "youtube",
    async buscar(consulta) {
      const d = (await chamar("search", {
        part: "snippet", type: "video", q: consulta, maxResults: "15", regionCode: "BR", relevanceLanguage: "pt", safeSearch: "strict",
      })) as { items?: { id?: { videoId?: string } }[] };
      return [...new Set((d.items ?? []).map((i) => i.id?.videoId).filter((x): x is string => typeof x === "string" && /^[\w-]{6,20}$/.test(x)))];
    },
    async detalhes(ids) {
      const validos = ids.filter((x) => /^[\w-]{6,20}$/.test(x)).slice(0, 50);
      if (!validos.length) return [];
      const d = (await chamar("videos", { part: "snippet,contentDetails,status", id: validos.join(","), maxResults: "50" })) as RespostaVideos;
      return (d.items ?? [])
        .filter((v) => v.id && v.snippet?.title && v.snippet.channelId)
        .map(
          (v): VideoYoutube => ({
            id: v.id!,
            titulo: v.snippet!.title!,
            canalId: v.snippet!.channelId!,
            canalNome: v.snippet!.channelTitle ?? "",
            publicadoEm: v.snippet!.publishedAt ?? null,
            duracaoSegundos: duracaoEmSegundos(v.contentDetails?.duration),
            incorporavel: v.status?.embeddable === true,
            publico: v.status?.privacyStatus === "public",
            aoVivo: (v.snippet!.liveBroadcastContent ?? "none") !== "none",
          }),
        );
    },
  };
}
