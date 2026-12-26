import { BuscaIndisponivel, type ProvedorBusca, type ResultadoBusca } from "./tipos";

type RespostaTavily = { results?: { title?: string; url?: string; content?: string }[] };

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Tavily Search API (plano gratuito: 1.000 pesquisas por mês, sem cartão).
 * Autenticação por "Authorization: Bearer". Pesquisa "basic" = 1 crédito.
 * Os termos proíbem guardar os resultados: quem chama não deve gravá-los.
 * Tentativas limitadas (3) com espera progressiva; sem laço infinito.
 */
export function criarTavily(chave: string, fetcher: typeof fetch = fetch, esperar = espera): ProvedorBusca {
  return {
    nome: "tavily",
    custoPorConsultaUsd: 0, // plano gratuito; o limite diário protege a cota mensal
    async buscar(consulta, limite, dominios) {
      const corpo = JSON.stringify({
        query: consulta,
        max_results: Math.min(20, limite),
        search_depth: "basic",
        topic: "general",
        country: "brazil",
        ...(dominios?.length ? { include_domains: dominios } : {}),
      });
      let ultimoErro: BuscaIndisponivel | null = null;
      for (let tentativa = 0; tentativa < 3; tentativa++) {
        if (tentativa > 0) await esperar(1000 * 2 ** (tentativa - 1));
        let resp: Response;
        try {
          resp = await fetcher("https://api.tavily.com/search", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${chave}` },
            body: corpo,
            signal: AbortSignal.timeout(15_000),
          });
        } catch {
          ultimoErro = new BuscaIndisponivel("O serviço de busca não respondeu.", true);
          continue;
        }
        if (resp.status === 401 || resp.status === 403) {
          const txt = (await resp.text().catch(() => "")).replace(/tvly-[\w-]+/g, "tvly-…").slice(0, 120);
          throw new BuscaIndisponivel(`A chave do serviço de busca foi recusada (${resp.status}: ${txt || "sem detalhe"}). Verifique a configuração.`, false);
        }
        if (resp.status === 432 || resp.status === 433)
          throw new BuscaIndisponivel("A cota gratuita de pesquisas do mês acabou. Ela renova no próximo mês; até lá, adicione provas pelo PDF.", false);
        if (resp.status === 429 || resp.status >= 500) {
          ultimoErro = new BuscaIndisponivel("O serviço de busca está sobrecarregado ou no limite de uso.", true);
          continue;
        }
        if (!resp.ok) throw new BuscaIndisponivel(`O serviço de busca respondeu com erro ${resp.status}.`, false);
        const dados = (await resp.json()) as RespostaTavily;
        return (dados.results ?? [])
          .filter((r) => r.url && r.title)
          .map<ResultadoBusca>((r) => ({ titulo: r.title!, url: r.url!, trecho: (r.content ?? "").slice(0, 300) }));
      }
      throw ultimoErro ?? new BuscaIndisponivel("Falha na busca.", true);
    },
  };
}
