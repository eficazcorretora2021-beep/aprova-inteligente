import { BuscaIndisponivel, type ProvedorBusca, type ResultadoBusca } from "./tipos";

type RespostaBrave = { web?: { results?: { title?: string; url?: string; description?: string }[] } };

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Brave Search API. Autenticação pelo cabeçalho X-Subscription-Token.
 * Tentativas limitadas (3) com espera progressiva; sem laço infinito.
 */
export function criarBrave(chave: string, fetcher: typeof fetch = fetch, esperar = espera): ProvedorBusca {
  return {
    nome: "brave",
    custoPorConsultaUsd: 0.005,
    async buscar(consulta, limite) {
      const url = new URL("https://api.search.brave.com/res/v1/web/search");
      url.searchParams.set("q", consulta);
      url.searchParams.set("count", String(Math.min(20, limite)));
      url.searchParams.set("country", "BR");
      url.searchParams.set("search_lang", "pt-br");
      url.searchParams.set("safesearch", "strict");

      let ultimoErro: BuscaIndisponivel | null = null;
      for (let tentativa = 0; tentativa < 3; tentativa++) {
        if (tentativa > 0) await esperar(1000 * 2 ** (tentativa - 1));
        let resp: Response;
        try {
          resp = await fetcher(url, {
            headers: { Accept: "application/json", "X-Subscription-Token": chave },
            signal: AbortSignal.timeout(10_000),
          });
        } catch {
          ultimoErro = new BuscaIndisponivel("O serviço de busca não respondeu.", true);
          continue;
        }
        if (resp.status === 401 || resp.status === 403)
          throw new BuscaIndisponivel("A chave do serviço de busca foi recusada. Verifique a configuração.", false);
        if (resp.status === 429 || resp.status >= 500) {
          ultimoErro = new BuscaIndisponivel("O serviço de busca está sobrecarregado ou no limite de uso.", true);
          continue;
        }
        if (!resp.ok) throw new BuscaIndisponivel(`O serviço de busca respondeu com erro ${resp.status}.`, false);
        const dados = (await resp.json()) as RespostaBrave;
        return (dados.web?.results ?? [])
          .filter((r) => r.url && r.title)
          .map<ResultadoBusca>((r) => ({
            titulo: r.title!.replace(/<[^>]+>/g, ""),
            url: r.url!,
            trecho: (r.description ?? "").replace(/<[^>]+>/g, ""),
          }));
      }
      throw ultimoErro ?? new BuscaIndisponivel("Falha na busca.", true);
    },
  };
}
