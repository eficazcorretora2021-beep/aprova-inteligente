import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { diasEntre, formatarData, hojeBrasil } from "@/lib/datas";
import { calcularPainel, concursoPadrao, formatarHoras } from "@/lib/painel/indicadores";
import { carregarRelatorios } from "@/lib/relatorios/gerar";
import { ROTULO_STATUS } from "@/lib/desempenho/rotulos";
import type { StatusDominio } from "@/lib/desempenho/dominio";
import { ItemAtividade, type Atividade } from "@/components/plano/item-atividade";
import { BarrasHorizontais } from "@/components/graficos";

export const metadata: Metadata = { title: "Painel | Aprova Inteligente" };

const ORDEM_STATUS: StatusDominio[] = ["necessita_reforco", "em_aprendizagem", "em_desenvolvimento", "em_revisao", "dominio_consistente", "nao_iniciado"];

function Indicador({ titulo, valor, detalhe }: { titulo: string; valor: string; detalhe?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-sm text-slate-500">{titulo}</p>
      <p className="text-2xl font-semibold text-slate-900">{valor}</p>
      {detalhe && <p className="text-xs text-slate-600">{detalhe}</p>}
    </div>
  );
}

function Progresso({ rotulo, valor, detalhe }: { rotulo: string; valor: number | null; detalhe: string }) {
  const v = Math.max(0, Math.min(100, valor ?? 0));
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between gap-2 text-sm">
        <span className="font-medium text-slate-800">{rotulo}</span>
        <span className="tabular-nums text-slate-900">{valor === null ? "—" : `${valor.toLocaleString("pt-BR")}%`}</span>
      </div>
      <div className="h-3 rounded-r-[4px] bg-slate-100" role="progressbar" aria-label={rotulo} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)} aria-valuetext={detalhe}>
        <div className="h-3 rounded-r-[4px] bg-[#257de0]" style={{ width: `${v}%` }} />
      </div>
      <p className="text-xs text-slate-600">{detalhe}</p>
    </div>
  );
}

export default async function PaginaPainel({ searchParams }: PageProps<"/painel">) {
  const usuario = await exigirUsuario();
  const sp = await searchParams;
  const supabase = await criarClienteServidor();
  const hoje = hojeBrasil();
  const { data: concursos } = await supabase.from("concursos").select("id, nome, cargo, banca_nome, data_prova, created_at").order("created_at", { ascending: false });
  const pedido = Array.isArray(sp.concurso) ? sp.concurso[0] : sp.concurso;
  const ativoId = concursos?.some((c) => c.id === pedido) ? pedido! : concursoPadrao(concursos ?? [], hoje);
  const c = concursos?.find((x) => x.id === ativoId) ?? null;

  const cabecalho = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold text-slate-900">Olá, {usuario.nome}!</h1>
      <Link href="/concursos/novo" className="rounded-lg bg-indigo-700 px-4 py-2.5 font-semibold text-white hover:bg-indigo-800">Cadastrar concurso</Link>
    </div>
  );

  if (!c)
    return (
      <section className="flex flex-col gap-5">
        {cabecalho}
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-slate-700">
          <h2 className="text-lg font-semibold text-slate-900">Comece por aqui</h2>
          <p className="mt-1 text-sm">Você ainda não cadastrou nenhum concurso.</p>
          <ol className="mt-2 list-decimal pl-5 text-sm">
            <li>Cadastre o concurso e envie o edital.</li>
            <li>Confira as disciplinas e os assuntos.</li>
            <li>Faça o diagnóstico e gere o plano de estudos.</li>
          </ol>
        </div>
      </section>
    );

  const DO_CONCURSO = "assuntos!inner(disciplinas!inner(concurso_id))";
  const FILTRO = "assuntos.disciplinas.concurso_id";
  const [{ data: plano }, { data: disciplinas }, { data: assuntos }, { data: respostas }, { data: desempenho }, { count: aulasPendentes }] = await Promise.all([
    supabase.from("planos").select("id").eq("concurso_id", c.id).eq("ativo", true).maybeSingle(),
    supabase.from("disciplinas").select("id, nome").eq("concurso_id", c.id),
    supabase.from("assuntos").select("id, nome, disciplina_id, disciplinas!inner(concurso_id)").eq("disciplinas.concurso_id", c.id).is("parent_id", null),
    supabase.from("respostas").select(`assunto_id, correta, tempo_segundos, ${DO_CONCURSO}`).eq(FILTRO, c.id),
    supabase.from("desempenho_assuntos").select(`assunto_id, total_respondidas, total_acertos, sessoes, ${DO_CONCURSO}`).eq(FILTRO, c.id),
    supabase.from("aulas_recomendadas").select(`id, ${DO_CONCURSO}`, { count: "exact", head: true }).eq(FILTRO, c.id).eq("status", "recomendada"),
  ]);
  const { data: ativs } = plano
    ? await supabase
        .from("atividades")
        .select("id, data, ordem, tipo, status, objetivo, tempo_sugerido_min, qtd_questoes, proxima_revisao, assunto_id, assuntos(nome, disciplinas(nome))")
        .eq("plano_id", plano.id)
        .order("data")
        .order("ordem")
    : { data: null };
  const atividades = (ativs ?? []) as unknown as Atividade[];
  const porId = new Map(atividades.map((a) => [a.id, a]));
  const p = calcularPainel({
    hoje,
    dataProva: c.data_prova,
    atividades: atividades.map((a) => ({ id: a.id, data: a.data, tipo: a.tipo, status: a.status, assuntoId: a.assunto_id, qtdQuestoes: a.qtd_questoes, tempoMin: a.tempo_sugerido_min })),
    respostas: (respostas ?? []).map((r) => ({ assuntoId: r.assunto_id, correta: r.correta, tempo: r.tempo_segundos })),
    assuntos: new Map((assuntos ?? []).map((a) => [a.id, { nome: a.nome, disciplinaId: a.disciplina_id }])),
    disciplinas: new Map((disciplinas ?? []).map((d) => [d.id, d.nome])),
    desempenho: (desempenho ?? []).map((d) => ({ assuntoId: d.assunto_id, respondidas: d.total_respondidas, acertos: d.total_acertos, sessoes: d.sessoes })),
  });
  const rel = plano ? await carregarRelatorios(supabase, c.id, hoje) : null;
  const semanas = rel ? [...rel.semanas, ...(rel.atual ? [rel.atual] : [])] : [];
  const criticos = new Set(p.criticos.map((x) => x.id));
  const destaques = (a: Atividade) => [
    ...(a.tipo === "revisao" && a.data < hoje && a.status !== "concluida" ? [{ texto: `Revisão atrasada (era ${formatarData(a.data)})`, tom: "alerta" as const }] : []),
    ...(a.assunto_id && criticos.has(a.assunto_id) ? [{ texto: "Assunto crítico", tom: "critico" as const }] : []),
    ...(a.tipo === "reforco_aula" ? [{ texto: "Aula de reforço", tom: "info" as const }] : []),
  ];
  const deHoje = [...p.revisoesAtrasadas, ...p.hoje].map((x) => porId.get(x.id)!);
  const feitasHoje = p.hoje.filter((a) => a.status === "concluida").length;

  return (
    <section className="flex flex-col gap-5">
      {cabecalho}

      {(concursos?.length ?? 0) > 1 && (
        <form method="get" action="/painel" className="flex flex-wrap items-end gap-2">
          <div className="flex flex-col gap-1 text-sm font-medium text-slate-800">
            <label htmlFor="painel-concurso">Concurso mostrado no painel</label>
            <select id="painel-concurso" name="concurso" defaultValue={c.id} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900">
              {concursos!.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
            </select>
          </div>
          <button type="submit" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">Mostrar</button>
        </form>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Concurso ativo</p>
            <h2 className="text-xl font-semibold text-slate-900">{c.nome}</h2>
            <p className="text-sm text-slate-600">{[c.cargo, c.banca_nome && `Banca: ${c.banca_nome}`].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="sm:text-right">
            <p className="text-sm text-slate-500">{c.data_prova ? `Prova em ${formatarData(c.data_prova)}` : "Data da prova não definida"}</p>
            <p className="text-2xl font-semibold text-slate-900">
              {p.diasRestantes === null ? "—" : p.diasRestantes < 0 ? "Prova realizada" : p.diasRestantes === 0 ? "É hoje!" : `Faltam ${p.diasRestantes} dia(s)`}
            </p>
          </div>
        </div>
        <Link href={`/concursos/${c.id}`} className="mt-2 inline-block text-sm font-medium text-indigo-700 underline">Abrir o concurso</Link>
      </div>

      <section aria-labelledby="titulo-hoje" className="rounded-2xl border-2 border-indigo-200 bg-white p-5">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="titulo-hoje" className="text-lg font-semibold text-slate-900">O que preciso estudar hoje?</h2>
          {p.hoje.length > 0 && <p className="text-sm text-slate-600">{feitasHoje} de {p.hoje.length} concluída(s)</p>}
        </div>
        {!plano ? (
          <p className="text-sm text-slate-700">
            Você ainda não tem plano de estudos. <Link href={`/concursos/${c.id}/plano`} className="font-medium text-indigo-700 underline">Gerar o plano</Link>
          </p>
        ) : deHoje.length ? (
          <ul className="flex flex-col gap-2">
            {deHoje.map((a) => <ItemAtividade key={a.id} a={a} concursoId={c.id} destaque={destaques(a)} data={a.data !== hoje} />)}
          </ul>
        ) : (
          <p className="text-sm text-slate-700">Nada programado para hoje. {p.proximas[0] ? `A próxima atividade é em ${formatarData(p.proximas[0].data)}.` : ""}</p>
        )}
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Indicador titulo="Questões feitas" valor={p.questoes.toLocaleString("pt-BR")} detalhe={`${p.acertos} certas`} />
        <Indicador titulo="Acertos" valor={p.percentual === null ? "—" : `${p.percentual.toLocaleString("pt-BR")}%`} detalhe="em todas as questões" />
        <Indicador titulo="Horas de estudo" valor={formatarHoras(p.minutosEstudo)} detalhe="estimadas" />
        <Indicador titulo="Revisões para fazer" valor={`${p.revisoesPendentes}`} detalhe={p.revisoesAtrasadas.length ? `até hoje, ${p.revisoesAtrasadas.length} atrasada(s)` : "até hoje, nenhuma atrasada"} />
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold text-slate-900">Progresso</h2>
          <Progresso rotulo="Edital" valor={p.edital.percentual} detalhe={`${p.edital.estudados} de ${p.edital.total} assuntos já trabalhados`} />
          <Progresso
            rotulo="Planejamento até hoje"
            valor={p.plano.percentual}
            detalhe={plano ? `${p.plano.concluidasAteHoje} de ${p.plano.programadasAteHoje} atividades concluídas até hoje (${p.plano.concluidasTotal} de ${p.plano.total} no plano todo)` : "Sem plano de estudos"}
          />
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="mb-2 text-lg font-semibold text-slate-900">Assuntos com maior dificuldade</h2>
          {p.criticos.length ? (
            <ul className="flex flex-col gap-2 text-sm">
              {p.criticos.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <span className="mr-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-900">{x.percentual.toLocaleString("pt-BR")}%</span>
                    {x.disciplina}: {x.nome}
                  </span>
                  <Link href={`/concursos/${c.id}/reforco/${x.id}`} className="font-medium text-indigo-700 underline" aria-label={`Reforço: ${x.nome}`}>Reforço</Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-600">Nenhum assunto abaixo de 60% (com pelo menos 10 questões respondidas).</p>
          )}
          {(aulasPendentes ?? 0) > 0 && (
            <p className="mt-3 text-sm text-slate-700">
              {aulasPendentes} aula(s) de reforço recomendada(s) esperando por você. <Link href={`/concursos/${c.id}/reforco`} className="font-medium text-indigo-700 underline">Ver aulas</Link>
            </p>
          )}
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 text-lg font-semibold text-slate-900">Desempenho por disciplina</h2>
          {p.questoes ? (
            <BarrasHorizontais
              titulo="Percentual de acertos por disciplina"
              itens={p.porDisciplina.map((d) => ({ rotulo: d.nome, valor: d.percentual, detalhe: `${d.acertos} de ${d.respondidas}` }))}
            />
          ) : (
            <p className="text-sm text-slate-600">Responda às questões do plano para ver o seu desempenho.</p>
          )}
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 text-lg font-semibold text-slate-900">Situação dos assuntos</h2>
          <BarrasHorizontais
            titulo={`Percentual dos ${p.edital.total} assuntos do edital em cada situação`}
            itens={ORDEM_STATUS.map((s) => ({
              rotulo: ROTULO_STATUS[s],
              valor: p.edital.total ? Math.round((p.porStatus[s] / p.edital.total) * 1000) / 10 : 0,
              detalhe: `${p.porStatus[s]} assunto(s)`,
            }))}
          />
          <p className="mt-2 text-xs text-slate-500">Domínio só é considerado com pelo menos 10 questões e em sessões diferentes.</p>
        </div>
      </div>

      {semanas.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold text-slate-900">Evolução semanal</h2>
            <Link href={`/concursos/${c.id}/relatorios`} className="text-sm font-medium text-indigo-700 underline">Ver relatórios</Link>
          </div>
          <BarrasHorizontais
            titulo="Percentual de acertos por semana"
            itens={semanas.slice(-8).map((s) => ({
              rotulo: `Semana ${s.semana.numero}${rel?.atual && s.semana.inicio === rel.atual.semana.inicio ? " (atual)" : ""}`,
              valor: s.percentual,
              detalhe: `${s.questoesRealizadas} questões`,
            }))}
          />
        </div>
      )}

      {p.proximas.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold text-slate-900">Próximas atividades</h2>
            <Link href={`/concursos/${c.id}/plano`} className="text-sm font-medium text-indigo-700 underline">Ver o plano completo</Link>
          </div>
          <ul className="flex flex-col gap-2">
            {p.proximas.map((x) => {
              const a = porId.get(x.id)!;
              return <ItemAtividade key={a.id} a={a} concursoId={c.id} destaque={destaques(a)} data />;
            })}
          </ul>
        </div>
      )}

      <MeusConcursos concursos={concursos ?? []} hoje={hoje} />
    </section>
  );
}

function MeusConcursos({ concursos, hoje }: { concursos: { id: string; nome: string; cargo: string | null; banca_nome: string | null; data_prova: string | null }[]; hoje: string }) {
  return (
    <div>
      <h2 className="mb-2 text-lg font-semibold text-slate-900">Meus concursos</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {concursos.map((c) => {
          const faltam = c.data_prova ? diasEntre(hoje, c.data_prova) : null;
          return (
            <li key={c.id}>
              <Link href={`/concursos/${c.id}`} className="block rounded-2xl border border-slate-200 bg-white p-4 hover:border-indigo-300">
                <p className="font-semibold text-slate-900">{c.nome}</p>
                <p className="text-sm text-slate-600">{[c.cargo, c.banca_nome].filter(Boolean).join(" · ")}</p>
                <p className="mt-2 text-sm text-slate-700">
                  {c.data_prova ? `Prova em ${formatarData(c.data_prova)}${faltam !== null && faltam >= 0 ? ` · faltam ${faltam} dia(s)` : ""}` : "Data da prova não definida"}
                </p>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
