import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/auth/sessao";
import { formatarData, hojeBrasil } from "@/lib/datas";
import { carregarRelatorios } from "@/lib/relatorios/gerar";
import type { DadosRelatorio } from "@/lib/relatorios/semanal";
import { BarrasComparadas, BarrasHorizontais } from "@/components/graficos";
import { BotaoPlano } from "@/components/plano/botao-plano";

export const metadata: Metadata = { title: "Relatórios semanais | Aprova Inteligente" };

const periodo = (d: DadosRelatorio) => `${formatarData(d.semana.inicio)} a ${formatarData(d.semana.fim)}`;
const horas = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`);

function Cartao({ titulo, valor, detalhe }: { titulo: string; valor: string; detalhe?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-sm text-slate-500">{titulo}</p>
      <p className="text-xl font-semibold text-slate-900">{valor}</p>
      {detalhe && <p className="text-xs text-slate-600">{detalhe}</p>}
    </div>
  );
}

export default async function PaginaRelatorios({ params, searchParams }: PageProps<"/concursos/[id]/relatorios">) {
  await exigirUsuario();
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await criarClienteServidor();
  const { data: c } = await supabase.from("concursos").select("id, nome").eq("id", id).maybeSingle();
  if (!c) notFound();
  const { semanas, atual, pendentes } = await carregarRelatorios(supabase, id, hojeBrasil());
  const { data: plano } = await supabase.from("planos").select("id").eq("concurso_id", id).eq("ativo", true).maybeSingle();

  const todas = [...(atual ? [atual] : []), ...[...semanas].reverse()];
  const pedida = Array.isArray(sp.semana) ? sp.semana[0] : sp.semana;
  const r = todas.find((s) => s.semana.inicio === pedida) ?? todas[0] ?? null;
  const ehAtual = !!(r && atual && r.semana.inicio === atual.semana.inicio);
  const anterior = r ? todas[todas.indexOf(r) + 1] ?? null : null;

  return (
    <section className="flex flex-col gap-5">
      <div>
        <Link href={`/concursos/${id}`} className="text-sm text-indigo-700 underline">← {c.nome}</Link>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">Relatórios semanais</h1>
        <p className="text-slate-600">
          Resumo de cada semana de estudo (7 dias a partir do início do plano). O tempo de estudo é estimado: soma o tempo gasto nas questões e o tempo sugerido das atividades sem questões que você concluiu.
        </p>
      </div>

      {!r ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-700">
          Os relatórios começam quando você gera o <Link href={`/concursos/${id}/plano`} className="underline">plano de estudos</Link>.
        </div>
      ) : (
        <>
          <nav aria-label="Escolher semana" className="flex flex-wrap gap-2">
            {todas.map((s) => (
              <Link
                key={s.semana.inicio}
                href={`/concursos/${id}/relatorios?semana=${s.semana.inicio}`}
                aria-current={s === r ? "page" : undefined}
                className={`rounded-lg border px-3 py-1.5 text-sm ${s === r ? "border-indigo-700 bg-indigo-50 font-medium text-indigo-900" : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"}`}
              >
                Semana {s.semana.numero}{atual && s.semana.inicio === atual.semana.inicio ? " (em andamento)" : ""}
              </Link>
            ))}
          </nav>
          {pendentes > 0 && <p className="text-sm text-slate-600">Há {pendentes} semana(s) antigas ainda sendo calculadas: recarregue a página para vê-las.</p>}

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-semibold text-slate-900">Semana {r.semana.numero}: {periodo(r)}</h2>
            {ehAtual && <p className="text-sm text-amber-800">Semana em andamento: os números ainda vão mudar. O relatório fica guardado quando a semana terminar.</p>}
            {r.comparacao && anterior && (
              <p className="mt-1 text-sm text-slate-700">
                Em relação à semana {anterior.semana.numero}: {r.comparacao.questoes >= 0 ? "+" : ""}{r.comparacao.questoes} questões
                {r.comparacao.percentual !== null ? ` e ${r.comparacao.percentual > 0 ? "+" : ""}${r.comparacao.percentual.toLocaleString("pt-BR")} pontos no aproveitamento` : ""}.
              </p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <Cartao titulo="Questões feitas" valor={`${r.questoesRealizadas}`} detalhe={`${r.questoesProgramadas} programadas no plano`} />
            <Cartao titulo="Acertos" valor={r.percentual === null ? "—" : `${r.percentual.toLocaleString("pt-BR")}%`} detalhe={`${r.corretas} certas, ${r.incorretas} erradas`} />
            <Cartao titulo="Tempo de estudo (estimado)" valor={horas(r.tempoEstudoMin)} />
            <Cartao titulo="Simulados finalizados" valor={`${r.simulados}`} />
            <Cartao titulo="Aulas recomendadas" valor={`${r.aulasRecomendadas}`} detalhe={`${r.aulasAssistidas} assistida(s)`} />
            <Cartao titulo="Revisões pendentes" valor={`${r.revisoesPendentes}`} />
            <Cartao titulo="Atividades não feitas" valor={`${r.naoRealizadas}`} detalhe="Não penalizam: recalcule o plano" />
            <Cartao titulo="Assuntos estudados" valor={`${r.assuntosEstudados.length}`} detalhe={`${r.disciplinasEstudadas.length} disciplina(s)`} />
          </div>

          {r.porDisciplina.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="mb-3 text-lg font-semibold text-slate-900">Desempenho por disciplina</h2>
              {anterior ? (
                <BarrasComparadas
                  titulo="Percentual de acertos: semana anterior e esta semana"
                  nomes={[`Semana ${anterior.semana.numero}`, `Semana ${r.semana.numero}`]}
                  itens={r.porDisciplina.map((d) => ({ rotulo: d.nome, a: d.percentualAnterior, b: d.percentual }))}
                />
              ) : (
                <BarrasHorizontais titulo="Percentual de acertos por disciplina" itens={r.porDisciplina.map((d) => ({ rotulo: d.nome, valor: d.percentual, detalhe: `${d.acertos} de ${d.realizadas}` }))} />
              )}
            </div>
          )}

          {todas.length >= 2 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="mb-3 text-lg font-semibold text-slate-900">Evolução semanal</h2>
              <BarrasHorizontais
                titulo="Percentual de acertos por semana"
                itens={[...todas].reverse().map((s) => ({ rotulo: `Semana ${s.semana.numero}`, valor: s.percentual, detalhe: `${s.questoesRealizadas} questões` }))}
              />
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="mb-2 text-lg font-semibold text-slate-900">Assuntos dominados na semana</h2>
              {r.dominados.length ? <ul className="list-disc pl-5 text-sm">{r.dominados.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="text-sm text-slate-600">Nenhum assunto com 80% ou mais (em pelo menos 5 questões) nesta semana.</p>}
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="mb-2 text-lg font-semibold text-slate-900">Assuntos com dificuldade</h2>
              {r.comDificuldade.length ? (
                <ul className="list-disc pl-5 text-sm">{r.comDificuldade.map((x) => <li key={x}>{x}</li>)}</ul>
              ) : (
                <p className="text-sm text-slate-600">Nenhum assunto abaixo de 60% (em pelo menos 3 questões) nesta semana.</p>
              )}
              {r.comDificuldade.length > 0 && <Link href={`/concursos/${id}/reforco`} className="mt-2 inline-block text-sm text-indigo-700 underline">Abrir o reforço</Link>}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="mb-2 text-lg font-semibold text-slate-900">Recomendações para a próxima semana</h2>
            <ul className="mb-4 list-disc pl-5 text-sm text-slate-800">{r.recomendacoes.map((x) => <li key={x}>{x}</li>)}</ul>
            {plano && <BotaoPlano concursoId={id} existe />}
          </div>
        </>
      )}
    </section>
  );
}
