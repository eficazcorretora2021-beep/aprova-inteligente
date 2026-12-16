/**
 * Gráficos simples em HTML/CSS (sem biblioteca), com tabela acessível.
 * Cores: paleta de dados validada (série 1 azul, série 2 laranja); textos sempre nas cores de texto.
 */
export const COR_SERIE_1 = "#257de0";
export const COR_SERIE_2 = "#f47230";

type Item = { rotulo: string; valor: number | null; detalhe?: string };

const largura = (v: number | null) => `${Math.max(0, Math.min(100, v ?? 0))}%`;
const texto = (v: number | null, sufixo: string) => (v === null ? "—" : `${v.toLocaleString("pt-BR")}${sufixo}`);

function Tabela({ titulo, colunas, linhas }: { titulo: string; colunas: string[]; linhas: (string | number)[][] }) {
  return (
    <details className="mt-2 text-sm">
      <summary className="cursor-pointer text-slate-600 underline">Ver em tabela</summary>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-max text-left text-sm">
          <caption className="sr-only">{titulo}</caption>
          <thead>
            <tr className="border-b border-slate-200 text-slate-600">
              {colunas.map((c) => <th key={c} scope="col" className="py-1 pr-4 font-medium">{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {linhas.map((l, i) => (
              <tr key={i} className="border-b border-slate-100">
                {l.map((v, j) => (j === 0 ? <th key={j} scope="row" className="py-1 pr-4 font-normal">{v}</th> : <td key={j} className="py-1 pr-4 tabular-nums">{v}</td>))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** Barras horizontais de uma série (percentuais de 0 a 100). */
export function BarrasHorizontais({ titulo, itens, sufixo = "%" }: { titulo: string; itens: Item[]; sufixo?: string }) {
  return (
    <figure className="flex flex-col gap-1">
      <figcaption className="text-sm font-medium text-slate-800">{titulo}</figcaption>
      <ul className="flex flex-col gap-2" aria-hidden="true">
        {itens.map((i) => (
          <li key={i.rotulo} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-2 text-sm sm:grid-cols-[minmax(0,14rem)_1fr_auto]" title={`${i.rotulo}: ${texto(i.valor, sufixo)}${i.detalhe ? ` (${i.detalhe})` : ""}`}>
            <span className="truncate text-slate-700">{i.rotulo}</span>
            <span className="h-3 rounded-r-[4px] bg-slate-100">
              <span className="block h-3 rounded-r-[4px]" style={{ width: largura(i.valor), backgroundColor: COR_SERIE_1 }} />
            </span>
            <span className="w-14 text-right tabular-nums text-slate-900">{texto(i.valor, sufixo)}</span>
          </li>
        ))}
      </ul>
      <Tabela titulo={titulo} colunas={["Item", "Valor", "Detalhe"]} linhas={itens.map((i) => [i.rotulo, texto(i.valor, sufixo), i.detalhe ?? ""])} />
    </figure>
  );
}

/** Duas séries lado a lado (ex.: semana anterior × esta semana), com legenda. */
export function BarrasComparadas({
  titulo, itens, nomes, sufixo = "%",
}: { titulo: string; itens: { rotulo: string; a: number | null; b: number | null }[]; nomes: [string, string]; sufixo?: string }) {
  return (
    <figure className="flex flex-col gap-1">
      <figcaption className="text-sm font-medium text-slate-800">{titulo}</figcaption>
      <div className="flex flex-wrap gap-4 text-xs text-slate-700" aria-hidden="true">
        <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: COR_SERIE_1 }} />{nomes[0]}</span>
        <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: COR_SERIE_2 }} />{nomes[1]}</span>
      </div>
      <ul className="flex flex-col gap-3" aria-hidden="true">
        {itens.map((i) => (
          <li key={i.rotulo} className="grid grid-cols-[minmax(0,10rem)_1fr] items-center gap-2 text-sm sm:grid-cols-[minmax(0,14rem)_1fr]">
            <span className="truncate text-slate-700">{i.rotulo}</span>
            <span className="flex flex-col gap-0.5">
              {([[i.a, COR_SERIE_1, nomes[0]], [i.b, COR_SERIE_2, nomes[1]]] as const).map(([v, cor, nome]) => (
                <span key={nome} className="grid grid-cols-[1fr_auto] items-center gap-2" title={`${i.rotulo} · ${nome}: ${texto(v, sufixo)}`}>
                  <span className="h-2.5 rounded-r-[4px] bg-slate-100">
                    <span className="block h-2.5 rounded-r-[4px]" style={{ width: largura(v), backgroundColor: cor }} />
                  </span>
                  <span className="w-14 text-right text-xs tabular-nums text-slate-900">{texto(v, sufixo)}</span>
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
      <Tabela titulo={titulo} colunas={["Item", nomes[0], nomes[1]]} linhas={itens.map((i) => [i.rotulo, texto(i.a, sufixo), texto(i.b, sufixo)])} />
    </figure>
  );
}
