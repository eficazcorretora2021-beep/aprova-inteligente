import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/auth/sessao";
import { formatarData, hojeBrasil } from "@/lib/datas";
import { ROTULO_TIPO_SIMULADO, simuladoPermitido } from "@/lib/simulados/regras";
import { NovoSimulado } from "@/components/simulados/novo-simulado";
import { SimuladoProvasReais } from "@/components/simulados/simulado-provas-reais";
import { BarrasHorizontais } from "@/components/graficos";

export const metadata: Metadata = { title: "Simulados | Aprova Inteligente" };

const dataBR = (iso: string) => formatarData(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso)));

export default async function PaginaSimulados({ params }: PageProps<"/concursos/[id]/simulados">) {
  await exigirUsuario();
  const { id } = await params;
  const supabase = await criarClienteServidor();
  const { data: c } = await supabase.from("concursos").select("id, nome, data_prova").eq("id", id).maybeSingle();
  if (!c) notFound();
  const [{ data: disciplinas }, { data: assuntos }, { data: simulados }] = await Promise.all([
    supabase.from("disciplinas").select("id, nome, qtd_questoes_prevista").eq("concurso_id", id).order("ordem"),
    supabase.from("assuntos").select("id, nome, disciplina_id, disciplinas!inner(concurso_id)").eq("disciplinas.concurso_id", id).is("parent_id", null).order("ordem"),
    supabase.from("simulados").select("id, tipo, iniciado_em, finalizado_em, acertos, configuracao, analise, distribuicao_estimada").eq("concurso_id", id).order("iniciado_em", { ascending: false }),
  ]);
  const { count: reais } = await supabase
    .from("questao_assuntos")
    .select("id, questoes!inner(id)", { count: "exact", head: true })
    .eq("concurso_id", id)
    .not("assunto_id", "is", null)
    .eq("questoes.origem", "oficial")
    .not("questoes.gabarito", "is", null)
    .neq("questoes.gabarito_status", "anulada");
  const permitido = simuladoPermitido(hojeBrasil(), c.data_prova);
  const lista = (disciplinas ?? []).map((d) => ({
    id: d.id, nome: d.nome, prevista: d.qtd_questoes_prevista,
    assuntos: (assuntos ?? []).filter((a) => a.disciplina_id === d.id).map((a) => ({ id: a.id, nome: a.nome })),
  }));
  const abertos = (simulados ?? []).filter((s) => !s.finalizado_em);
  const finalizados = (simulados ?? []).filter((s) => s.finalizado_em);
  const evolucao = [...finalizados].reverse().map((s, i) => {
    const a = s.analise as { percentual: number; total: number } | null;
    return { rotulo: `${i + 1}º · ${dataBR(s.finalizado_em!)}`, valor: a?.percentual ?? null, detalhe: `${ROTULO_TIPO_SIMULADO[s.tipo]}, ${s.acertos ?? 0} de ${a?.total ?? 0}` };
  });

  return (
    <section className="flex flex-col gap-5">
      <div>
        <Link href={`/concursos/${id}`} className="text-sm text-indigo-700 underline">← {c.nome}</Link>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">Simulados</h1>
        <p className="text-slate-600">
          Treine como na prova: uma questão por vez, sem ver a correção até finalizar. Ao finalizar, você recebe a análise e o plano de estudos é atualizado com o resultado.
        </p>
      </div>

      {abertos.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <h2 className="mb-2 text-lg font-semibold text-slate-900">Em andamento</h2>
          <ul className="flex flex-col gap-2 text-sm">
            {abertos.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>{ROTULO_TIPO_SIMULADO[s.tipo]} · {(s.configuracao as { total_montado?: number }).total_montado ?? "?"} questões · iniciado em {dataBR(s.iniciado_em)}</span>
                <Link href={`/concursos/${id}/simulados/${s.id}`} className="font-medium text-indigo-700 underline">Continuar</Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {permitido.ok && (
        <div className="rounded-2xl border border-indigo-200 bg-white p-5">
          <h2 className="mb-1 text-lg font-semibold text-slate-900">Com questões das provas anteriores</h2>
          {reais ? (
            <>
              <p className="mb-3 text-sm text-slate-600">{reais} questões reais com gabarito, na proporção em que caíram. Nada criado por IA.</p>
              <SimuladoProvasReais concursoId={id} />
            </>
          ) : (
            <p className="text-sm text-slate-600">
              Ainda não há provas guardadas. <Link href={`/concursos/${id}/provas`} className="underline">Buscar provas anteriores</Link>
            </p>
          )}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Novo simulado</h2>
        {lista.length ? (
          <NovoSimulado concursoId={id} disciplinas={lista} bloqueio={permitido.ok ? null : permitido.mensagem} />
        ) : (
          <p className="text-sm text-slate-600">Cadastre o <Link href={`/concursos/${id}/conteudo`} className="underline">conteúdo programático</Link> antes de montar um simulado.</p>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Histórico</h2>
        {!finalizados.length ? (
          <p className="text-sm text-slate-600">Nenhum simulado finalizado ainda.</p>
        ) : (
          <div className="flex flex-col gap-4">
            {evolucao.length >= 2 && <BarrasHorizontais titulo="Evolução do percentual de acertos" itens={evolucao} />}
            <ul className="divide-y divide-slate-100">
              {finalizados.map((s) => {
                const a = s.analise as { percentual: number; total: number } | null;
                return (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span>
                      {dataBR(s.finalizado_em!)} · {ROTULO_TIPO_SIMULADO[s.tipo]} · {s.acertos} de {a?.total} ({a?.percentual}%)
                      {s.distribuicao_estimada ? " · distribuição estimada" : ""}
                    </span>
                    <Link href={`/concursos/${id}/simulados/${s.id}`} className="font-medium text-indigo-700 underline">Ver resultado</Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
