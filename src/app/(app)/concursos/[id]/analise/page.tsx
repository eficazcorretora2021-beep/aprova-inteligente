import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/auth/sessao";
import { BotaoAnalise } from "@/components/provas/botao-analise";
import { Aviso } from "@/components/formulario";
import type { Confianca, Prioridade, ResultadoIncidencia } from "@/lib/analise/incidencia";

export const metadata: Metadata = { title: "Análise de incidência | Aprova Inteligente" };

const ROTULO_PRIORIDADE: Record<Prioridade, string> = {
  muito_alta: "Muito alta",
  alta: "Alta",
  media: "Média",
  baixa: "Baixa",
};
// Prioridade sempre aparece em texto; a marcação lateral só reforça.
const MARCA_PRIORIDADE: Record<Prioridade, string> = {
  muito_alta: "border-l-4 border-indigo-900",
  alta: "border-l-4 border-indigo-600",
  media: "border-l-4 border-indigo-300",
  baixa: "border-l-4 border-slate-200",
};
const ROTULO_CONFIANCA: Record<Confianca, string> = {
  alta: "Alta",
  media: "Média",
  baixa: "Baixa (poucas provas ou questões)",
  sem_dados: "Sem dados de provas (baseada só no edital)",
};

const pct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

export default async function PaginaAnalise({ params }: PageProps<"/concursos/[id]/analise">) {
  await exigirUsuario();
  const { id } = await params;
  const supabase = await criarClienteServidor();
  const { data: c } = await supabase.from("concursos").select("id, nome").eq("id", id).maybeSingle();
  if (!c) notFound();

  const { data: ultima } = await supabase
    .from("analises_incidencia")
    .select("id, calculada_em, resultado")
    .eq("concurso_id", id)
    .order("calculada_em", { ascending: false })
    .limit(1)
    .maybeSingle();
  const r = ultima?.resultado as (ResultadoIncidencia & { bancas?: string[] }) | undefined;
  const nomeDisciplina = new Map((r?.disciplinas ?? []).map((d) => [d.disciplinaId, d.nome]));
  const maxPct = Math.max(1, ...(r?.disciplinas ?? []).map((d) => d.percentualGeral));
  const somaPeso = (r?.disciplinas ?? []).reduce((t, d) => t + d.pesoEdital, 0) || 1;
  const assuntos = [...(r?.assuntos ?? [])].sort((a, b) => b.pontuacao - a.pontuacao);

  return (
    <section className="flex flex-col gap-5">
      <div>
        <Link href={`/concursos/${id}`} className="text-sm text-indigo-700 underline">← {c.nome}</Link>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">Análise de incidência</h1>
        <p className="text-slate-600">
          Mostra o que mais caiu nas provas anteriores confirmadas, combinado com o peso de cada disciplina no edital e a data da prova.
          É uma estimativa estatística: não garante o que vai cair.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <BotaoAnalise concursoId={id} jaExiste={!!r} />
        <p className="mt-2 text-sm text-slate-600">
          Usa apenas provas confirmadas com questões lidas. <Link href={`/concursos/${id}/provas`} className="text-indigo-700 underline">Gerenciar provas anteriores</Link>
        </p>
      </div>

      {!r ? (
        <Aviso tipo="info">Nenhuma análise calculada ainda.</Aviso>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Provas analisadas", String(r.totalProvas)],
              ["Questões classificadas", String(r.totalQuestoes)],
              ["Confiança", ROTULO_CONFIANCA[r.confianca]],
              ["Dias até a prova", r.diasAteProva === null ? "Data não definida" : String(r.diasAteProva)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl border border-slate-200 bg-white p-3">
                <dt className="text-xs text-slate-500">{k}</dt>
                <dd className="text-lg font-semibold text-slate-900">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-slate-500">
            Calculada em {new Date(ultima!.calculada_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}
            {r.bancas?.length ? ` · Bancas: ${r.bancas.join(", ")}` : ""}
            {r.questoesSemAssunto ? ` · ${r.questoesSemAssunto} questão(ões) sem assunto identificado` : ""}
          </p>

          {r.avisos.length > 0 && (
            <div className="flex flex-col gap-2">
              {r.avisos.map((a) => <Aviso key={a} tipo="info">{a}</Aviso>)}
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 text-lg font-semibold text-slate-900">Questões por disciplina</h2>
            {r.totalQuestoes === 0 ? (
              <p className="text-sm text-slate-600">Ainda não há questões classificadas para montar este gráfico.</p>
            ) : (
              <figure>
                <ul className="flex flex-col gap-3" aria-hidden="true">
                  {r.disciplinas.map((d) => (
                    <li key={d.disciplinaId} className="grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-3 sm:grid-cols-[14rem_1fr]">
                      <span className="truncate text-sm text-slate-800" title={d.nome}>{d.nome}</span>
                      <span className="flex items-center gap-2" title={`${d.nome}: ${d.questoes} questões (${pct(d.percentualGeral)})`}>
                        <span className="h-3 rounded-r bg-indigo-600" style={{ width: `${Math.max(0.5, (d.percentualGeral / maxPct) * 75)}%` }} />
                        <span className="whitespace-nowrap text-sm text-slate-700">{pct(d.percentualGeral)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
                <figcaption className="mt-2 text-xs text-slate-500">Percentual das questões das provas analisadas.</figcaption>
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-medium text-indigo-700">Ver como tabela</summary>
                  <table className="mt-2 w-full text-left text-sm">
                    <thead><tr className="text-slate-500"><th className="py-1 font-medium">Disciplina</th><th className="py-1 font-medium">Questões</th><th className="py-1 font-medium">% das questões</th><th className="py-1 font-medium">Participação no edital</th></tr></thead>
                    <tbody>
                      {r.disciplinas.map((d) => (
                        <tr key={d.disciplinaId} className="border-t border-slate-100 text-slate-800">
                          <td className="py-1">{d.nome}</td><td className="py-1">{d.questoes}</td><td className="py-1">{pct(d.percentualGeral)}</td><td className="py-1">{pct((d.pesoEdital / somaPeso) * 100)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              </figure>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="mb-1 text-lg font-semibold text-slate-900">Prioridade por assunto</h2>
            <p className="mb-3 text-sm text-slate-600">Ordenado da maior para a menor prioridade.</p>
            <div className="overflow-x-auto">
              <table className="w-full sm:min-w-[36rem] text-left text-sm">
                <thead>
                  <tr className="text-slate-500">
                    <th className="py-2 pl-3 font-medium">Assunto</th>
                    <th className="py-2 font-medium">Prioridade</th>
                    <th className="py-2 font-medium">Questões</th>
                    <th className="hidden py-2 font-medium sm:table-cell">Provas em que caiu</th>
                    <th className="hidden py-2 font-medium sm:table-cell">% na disciplina</th>
                  </tr>
                </thead>
                <tbody>
                  {assuntos.map((a) => (
                    <tr key={a.assuntoId} className={`border-t border-slate-100 text-slate-800 ${MARCA_PRIORIDADE[a.prioridade]}`}>
                      <td className="py-2 pl-3">
                        <span className="block">{a.nome}</span>
                        <span className="block text-xs text-slate-500">{nomeDisciplina.get(a.disciplinaId)}</span>
                      </td>
                      <td className="py-2">{ROTULO_PRIORIDADE[a.prioridade]}</td>
                      <td className="py-2">{a.questoes}</td>
                      <td className="hidden py-2 sm:table-cell">{a.provasComOcorrencia} de {r.totalProvas}</td>
                      <td className="hidden py-2 sm:table-cell">{pct(a.percentualNaDisciplina)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
