import type { MapaMental, TipoRamo } from "@/lib/ia/prompts-reforco";

const ESTILO: Record<TipoRamo, { rotulo: string; cor: string }> = {
  conceito: { rotulo: "Conceito", cor: "border-sky-300 bg-sky-50" },
  regra: { rotulo: "Regra", cor: "border-indigo-300 bg-indigo-50" },
  excecao: { rotulo: "Exceção", cor: "border-amber-300 bg-amber-50" },
  exemplo: { rotulo: "Exemplo", cor: "border-emerald-300 bg-emerald-50" },
  erro_comum: { rotulo: "Erro comum", cor: "border-red-300 bg-red-50" },
  dica: { rotulo: "Dica", cor: "border-violet-300 bg-violet-50" },
};

/** Mapa mental legível no celular: conceito central no topo e ramos em cartões. */
export function VerMapa({ mapa }: { mapa: MapaMental }) {
  return (
    <figure className="flex flex-col items-stretch gap-3" aria-label={`Mapa mental: ${mapa.titulo}`}>
      <figcaption className="text-lg font-semibold text-slate-900">{mapa.titulo}</figcaption>
      <div className="mx-auto max-w-md rounded-2xl border-2 border-indigo-600 bg-white px-4 py-3 text-center font-medium text-slate-900">{mapa.conceito_central}</div>
      <div className="mx-auto h-4 w-0.5 bg-slate-300" aria-hidden />
      <ul className="grid gap-3 sm:grid-cols-2">
        {mapa.ramos.map((r) => (
          <li key={r.titulo} className={`rounded-xl border p-3 ${ESTILO[r.tipo].cor}`}>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">{ESTILO[r.tipo].rotulo}</p>
            <p className="font-medium text-slate-900">{r.titulo}</p>
            <ul className="mt-1 list-disc pl-5 text-sm text-slate-800">{r.itens.map((i, k) => <li key={k}>{i}</li>)}</ul>
          </li>
        ))}
      </ul>
      {mapa.relacoes.length > 0 && (
        <div className="text-sm text-slate-700">
          <p className="font-medium">Relações</p>
          <ul className="list-disc pl-5">{mapa.relacoes.map((r, i) => <li key={i}><strong>{r.de}</strong> → <strong>{r.para}</strong>: {r.descricao}</li>)}</ul>
        </div>
      )}
      <p className="text-xs text-slate-500">Mapa gerado por IA com base nos seus erros. Pode conter erro: na dúvida, confira no material de referência.</p>
    </figure>
  );
}
