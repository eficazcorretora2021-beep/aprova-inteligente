import Link from "next/link";
import { diasEntre, formatarData } from "@/lib/datas";
import { formatarHoras } from "@/lib/painel/indicadores";
import type { ResumoConcurso } from "@/lib/concursos/resumo";

function textoProva(dataProva: string | null, hoje: string) {
  if (!dataProva) return "Data da prova não definida";
  const faltam = diasEntre(hoje, dataProva);
  return `Prova em ${formatarData(dataProva)} · ${faltam < 0 ? "já realizada" : faltam === 0 ? "é hoje!" : `faltam ${faltam} dia(s)`}`;
}

/** Todos os concursos da pessoa, cada um com o botão que volta ao ponto em que ela parou. */
export function ListaConcursos({ concursos, hoje, ultimoId, noPainelId }: { concursos: ResumoConcurso[]; hoje: string; ultimoId: string | null; noPainelId?: string }) {
  const comHoje = concursos.filter((c) => c.hoje.pendentes > 0);
  const minutos = comHoje.reduce((t, c) => t + c.hoje.minutos, 0);
  return (
    <div className="flex flex-col gap-3">
      {comHoje.length > 1 && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-slate-800">
          Somando os {comHoje.length} concursos, faltam <strong>{formatarHoras(minutos)}</strong> de estudo hoje. Se for muito, diminua as horas por dia em &quot;Editar dados&quot; de cada concurso e recalcule o plano.
        </p>
      )}
      <ul className="grid gap-3 sm:grid-cols-2">
        {concursos.map((c) => (
          <li key={c.id} className={`flex flex-col gap-3 rounded-2xl border bg-white p-4 ${c.id === (noPainelId ?? ultimoId) ? "border-2 border-indigo-300" : "border-slate-200"}`}>
            <div className="min-w-0">
              {c.id === ultimoId && <p className="text-xs font-medium uppercase tracking-wide text-indigo-700">Último aberto</p>}
              <h3 className="break-words font-semibold text-slate-900">{c.nome}</h3>
              <p className="text-sm text-slate-600">{[c.cargo, c.banca_nome].filter(Boolean).join(" · ")}</p>
              <p className="mt-1 text-sm text-slate-700">{textoProva(c.data_prova, hoje)}</p>
              {c.plano && (
                <p className="text-sm text-slate-700">
                  Plano: {c.plano.feitas} de {c.plano.total} atividades feitas
                  {c.hoje.pendentes ? ` · ${c.hoje.pendentes} para hoje` : ""}
                </p>
              )}
            </div>
            <div className="mt-auto flex flex-col gap-2">
              <p className="text-sm text-slate-600">{c.passo.detalhe}</p>
              <div className="flex flex-wrap items-center gap-3">
                <Link href={c.passo.href} aria-label={`${c.passo.rotulo}: ${c.nome}`} className="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-800">
                  {c.passo.rotulo}
                </Link>
                <Link href={`/concursos/${c.id}`} aria-label={`Abrir ${c.nome}`} className="text-sm font-medium text-indigo-700 underline">Abrir</Link>
                {noPainelId &&
                  (c.id === noPainelId ? (
                    <span className="text-sm text-slate-600">Mostrado abaixo</span>
                  ) : (
                    <Link href={`/painel?concurso=${c.id}`} aria-label={`Ver números de ${c.nome}`} className="text-sm font-medium text-indigo-700 underline">Ver números</Link>
                  ))}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
