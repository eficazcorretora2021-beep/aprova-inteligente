import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/auth/sessao";
import { Aviso } from "@/components/formulario";
import { BarrasHorizontais } from "@/components/graficos";
import { formatarTempo, rotuloOrigem, textoResposta, type QuestaoComOrigem } from "@/lib/questoes/origem";
import { ROTULO_TIPO_SIMULADO, variacao } from "@/lib/simulados/regras";
import type { AnaliseSimulado } from "@/lib/simulados/distribuir";
import { DescartarSimulado, FinalizarSimulado, QuestaoSimulado } from "@/components/simulados/questao-simulado";
import { BotaoReportar } from "@/components/bateria/acoes-bateria";

export const metadata: Metadata = { title: "Simulado | Aprova Inteligente" };

type Questao = QuestaoComOrigem & { id: string; enunciado: string; tipo: string; alternativas: { letra: string; texto: string }[] | null };
type Configuracao = { total_pedido?: number; total_montado?: number; faltaram?: { disciplina: string; faltam: number }[]; aviso_ia?: string | null; somente_oficiais?: boolean };

export default async function PaginaSimulado({ params, searchParams }: PageProps<"/concursos/[id]/simulados/[simuladoId]">) {
  await exigirUsuario();
  const { id, simuladoId } = await params;
  const sp = await searchParams;
  const supabase = await criarClienteServidor();
  const { data: s } = await supabase
    .from("simulados")
    .select("id, concurso_id, tipo, iniciado_em, finalizado_em, configuracao, distribuicao_estimada, analise, concursos(nome)")
    .eq("id", simuladoId)
    .eq("concurso_id", id)
    .maybeSingle();
  if (!s) notFound();
  const [{ data: itens }, { data: respostas }] = await Promise.all([
    supabase
      .from("simulado_questoes")
      .select("ordem, assunto_id, assuntos(nome, disciplinas(nome)), questoes(id, enunciado, tipo, origem, alternativas, ano, provas(nome, ano))")
      .eq("simulado_id", simuladoId)
      .order("ordem"),
    supabase.from("respostas").select("questao_id, resposta, correta, tempo_segundos").eq("simulado_id", simuladoId),
  ]);
  const lista = (itens ?? []).map((i) => {
    const a = i.assuntos as unknown as { nome: string; disciplinas: { nome: string } } | null;
    return { ordem: i.ordem, questao: i.questoes as unknown as Questao, assunto: a?.nome ?? "", disciplina: a?.disciplinas.nome ?? "" };
  });
  const resp = new Map((respostas ?? []).map((r) => [r.questao_id, r]));
  const cfg = (s.configuracao ?? {}) as Configuracao;
  const nomeConcurso = (s.concursos as unknown as { nome: string }).nome;
  const total = lista.length;
  const base = `/concursos/${id}/simulados/${simuladoId}`;

  const cabecalho = (
    <div>
      <Link href={`/concursos/${id}/simulados`} className="text-sm text-indigo-700 underline">← Simulados de {nomeConcurso}</Link>
      <h1 className="mt-1 text-2xl font-semibold text-slate-900">{ROTULO_TIPO_SIMULADO[s.tipo]}</h1>
      <p className="text-slate-600">{total} questões{(s.configuracao as Configuracao | null)?.somente_oficiais ? " de provas anteriores, na proporção em que caíram" : s.distribuicao_estimada ? " · distribuição estimada (o edital não informa a quantidade por disciplina)" : " · distribuição do edital"}</p>
    </div>
  );

  // ---------- Em andamento: uma questão por vez, sem correção ----------
  if (!s.finalizado_em) {
    const n = Math.min(Math.max(1, Number(Array.isArray(sp.q) ? sp.q[0] : sp.q) || 1), Math.max(1, total));
    const atual = lista[n - 1];
    const respondidas = lista.filter((l) => resp.has(l.questao.id)).length;
    return (
      <section className="flex flex-col gap-5">
        {cabecalho}
        {cfg.total_pedido && cfg.total_montado && cfg.total_montado < cfg.total_pedido && (
          <Aviso tipo="info">
            Este simulado ficou com {cfg.total_montado} de {cfg.total_pedido} questões porque não havia questões suficientes
            {cfg.faltaram?.length ? ` em ${cfg.faltaram.map((f) => f.disciplina).join(", ")}` : ""}. Cadastre provas anteriores para ter mais questões.
          </Aviso>
        )}
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          {atual ? (
            <QuestaoSimulado
              key={`${atual.questao.id}-${resp.get(atual.questao.id)?.resposta ?? ""}`}
              simuladoId={simuladoId}
              base={base}
              numero={n}
              total={total}
              respostaAtual={resp.get(atual.questao.id)?.resposta ?? null}
              questao={{
                id: atual.questao.id, enunciado: atual.questao.enunciado, tipo: atual.questao.tipo, alternativas: atual.questao.alternativas ?? [],
                origemRotulo: rotuloOrigem(atual.questao).rotulo, origemAviso: rotuloOrigem(atual.questao).aviso, disciplina: atual.disciplina,
              }}
            />
          ) : (
            <p className="text-sm text-slate-600">Este simulado não tem questões.</p>
          )}
        </div>
        <nav aria-label="Ir para a questão" className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="mb-2 text-sm text-slate-700">Respondidas: {respondidas} de {total}</p>
          <ol className="flex flex-wrap gap-1.5">
            {lista.map((l, i) => {
              const feita = resp.has(l.questao.id);
              return (
                <li key={l.ordem}>
                  <Link
                    href={`${base}?q=${i + 1}`}
                    aria-current={i + 1 === n ? "step" : undefined}
                    aria-label={`Questão ${i + 1}${feita ? ", respondida" : ", em branco"}`}
                    className={`flex h-9 w-9 items-center justify-center rounded-lg border text-sm ${i + 1 === n ? "border-indigo-700 font-semibold" : "border-slate-200"} ${feita ? "bg-indigo-50 text-indigo-900" : "bg-white text-slate-700"}`}
                  >
                    {i + 1}
                  </Link>
                </li>
              );
            })}
          </ol>
        </nav>
        <div className="flex flex-col gap-3">
          <FinalizarSimulado simuladoId={simuladoId} emBranco={total - respondidas} />
          <DescartarSimulado simuladoId={simuladoId} concursoId={id} />
        </div>
      </section>
    );
  }

  // ---------- Finalizado: resultado, comparação e revisão das questões ----------
  const an = s.analise as AnaliseSimulado;
  const ids = lista.map((l) => l.questao.id);
  const [{ data: gabs }, { data: anteriores }] = await Promise.all([
    ids.length ? supabase.from("questoes").select("id, gabarito, comentario").in("id", ids) : Promise.resolve({ data: [] as { id: string; gabarito: string | null; comentario: string | null }[] }),
    supabase.from("simulados").select("id, finalizado_em, analise").eq("concurso_id", id).not("finalizado_em", "is", null).lt("finalizado_em", s.finalizado_em).order("finalizado_em", { ascending: false }).limit(1),
  ]);
  const gab = new Map((gabs ?? []).map((g) => [g.id, g]));
  const anterior = anteriores?.[0]?.analise as AnaliseSimulado | undefined;
  const dif = variacao(an.percentual, anterior?.percentual);
  const antDisc = new Map((anterior?.porDisciplina ?? []).map((d) => [d.id, d.percentual]));

  return (
    <section className="flex flex-col gap-5">
      {cabecalho}
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-500">Acertos</p>
          <p className="text-2xl font-semibold">{an.acertos} de {an.total}</p>
          <p className="text-sm text-slate-600">{an.percentual}%</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-500">Pontuação</p>
          <p className="text-2xl font-semibold">{an.pontuacao.toLocaleString("pt-BR")}</p>
          <p className="text-sm text-slate-600">de {an.pontuacaoMaxima.toLocaleString("pt-BR")} (com os pesos do edital)</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-500">Tempo nas questões</p>
          <p className="text-2xl font-semibold">{formatarTempo(an.tempoTotal)}</p>
          <p className="text-sm text-slate-600">{an.tempoMedio !== null ? `média de ${formatarTempo(an.tempoMedio)} por questão` : ""}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-500">Comparado ao simulado anterior</p>
          <p className="text-2xl font-semibold">{dif === null ? "—" : `${dif > 0 ? "+" : ""}${dif.toLocaleString("pt-BR")} pontos`}</p>
          <p className="text-sm text-slate-600">{dif === null ? "Este é o primeiro simulado finalizado." : `antes: ${anterior!.percentual}%`}</p>
        </div>
      </div>
      {an.emBranco > 0 && <p className="text-sm text-slate-700">{an.emBranco} questão(ões) ficaram em branco e contam como não acertadas.</p>}

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Desempenho por disciplina</h2>
        <BarrasHorizontais
          titulo="Percentual de acertos por disciplina"
          itens={an.porDisciplina.map((d) => {
            const v = variacao(d.percentual, antDisc.get(d.id));
            return { rotulo: d.nome, valor: d.percentual, detalhe: `${d.acertos} de ${d.total}${v !== null ? `; ${v > 0 ? "+" : ""}${v} pontos em relação ao anterior` : ""}` };
          })}
        />
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Desempenho por assunto</h2>
        <BarrasHorizontais titulo="Percentual de acertos por assunto" itens={an.porAssunto.map((a) => ({ rotulo: a.nome, valor: a.percentual, detalhe: `${a.acertos} de ${a.total}` }))} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="mb-2 text-lg font-semibold text-slate-900">Pontos fortes</h2>
          {an.pontosFortes.length ? <ul className="list-disc pl-5 text-sm text-slate-800">{an.pontosFortes.map((p) => <li key={p}>{p}</li>)}</ul> : <p className="text-sm text-slate-600">Nenhuma disciplina com 75% ou mais (e pelo menos 3 questões) neste simulado.</p>}
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="mb-2 text-lg font-semibold text-slate-900">Pontos a reforçar</h2>
          {an.pontosFracos.length ? <ul className="list-disc pl-5 text-sm text-slate-800">{an.pontosFracos.map((p) => <li key={p}>{p}</li>)}</ul> : <p className="text-sm text-slate-600">Nenhum assunto abaixo de 60% (com pelo menos 2 questões) neste simulado.</p>}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-2 text-lg font-semibold text-slate-900">Recomendações</h2>
        <ul className="list-disc pl-5 text-sm text-slate-800">{an.recomendacoes.map((r) => <li key={r}>{r}</li>)}</ul>
        <p className="mt-3 text-sm text-slate-600">
          O resultado já foi usado no seu desempenho por assunto. Veja o <Link href={`/concursos/${id}/plano`} className="underline">plano de estudos</Link> e o <Link href={`/concursos/${id}/reforco`} className="underline">reforço</Link>.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Revisão das questões</h2>
        <ol className="flex flex-col gap-4">
          {lista.map((l, i) => {
            const r = resp.get(l.questao.id);
            const g = gab.get(l.questao.id);
            const origem = rotuloOrigem(l.questao);
            return (
              <li key={l.ordem} className="rounded-lg border border-slate-200 p-3 text-sm">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-slate-900">
                    {i + 1}. {l.disciplina} · {l.assunto}
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${!r ? "bg-slate-100 text-slate-700" : r.correta ? "bg-emerald-100 text-emerald-900" : "bg-red-100 text-red-900"}`}>
                    {!r ? "Em branco" : r.correta ? "Acertou" : "Errou"}
                  </span>
                </div>
                <p className="mb-1 text-xs text-slate-500">{origem.rotulo}</p>
                {origem.aviso && <p className="mb-1 text-xs text-amber-800">{origem.aviso}</p>}
                <details>
                  <summary className="cursor-pointer text-slate-700 underline">Ver enunciado e comentário</summary>
                  <p className="mt-2 whitespace-pre-line break-words text-slate-900">{l.questao.enunciado}</p>
                  {l.questao.tipo !== "certo_errado" && (
                    <ul className="mt-2 flex flex-col gap-1">
                      {(l.questao.alternativas ?? []).map((a) => (
                        <li key={a.letra} className={a.letra === g?.gabarito ? "font-medium text-emerald-800" : ""}>
                          ({a.letra}) {a.texto}
                        </li>
                      ))}
                    </ul>
                  )}
                  {g?.comentario && <p className="mt-2 whitespace-pre-line rounded-lg bg-slate-50 p-2 text-slate-800">{g.comentario}</p>}
                  <div className="mt-2"><BotaoReportar questaoId={l.questao.id} /></div>
                </details>
                <p className="mt-1 text-slate-700">
                  Sua resposta: {r ? textoResposta(l.questao.tipo, r.resposta) : "—"} · Gabarito: {g?.gabarito ? textoResposta(l.questao.tipo, g.gabarito) : "—"}
                  {r?.tempo_segundos ? ` · ${formatarTempo(r.tempo_segundos)}` : ""}
                </p>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
