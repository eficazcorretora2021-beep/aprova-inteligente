import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/auth/sessao";
import { Aviso } from "@/components/formulario";
import { BotaoPlano } from "@/components/plano/botao-plano";
import { StatusAtividade } from "@/components/plano/status-atividade";
import { diasEntre, formatarData, hojeBrasil } from "@/lib/datas";
import { DESCRICAO_FASE, faseDoDia, type Fase } from "@/lib/planejamento/gerar";

export const metadata: Metadata = { title: "Plano de estudos | Aprova Inteligente" };

const TIPO: Record<string, string> = {
  estudo: "Estudo",
  recuperacao: "Reforço",
  revisao: "Revisão",
  reforco_aula: "Aula de reforço",
  revisao_leve: "Revisão leve",
  descanso: "Descanso",
};
const STATUS: Record<string, string> = { pendente: "Pendente", concluida: "Concluída", adiada: "Adiada", nao_realizada: "Não realizada" };
const NOME_FASE: Record<Fase, string> = {
  base: "Construção da base",
  aprofundamento: "Aprofundamento",
  intensiva: "Fase intensiva",
  reta_final: "Reta final",
  revisao_leve: "Revisão leve",
  vespera: "Véspera da prova",
};
const DIA_SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const rotuloData = (d: string) => `${DIA_SEMANA[new Date(`${d}T00:00:00Z`).getUTCDay()]}, ${formatarData(d)}`;

type Atividade = {
  id: string; data: string; ordem: number; tipo: string; status: string; objetivo: string | null; tempo_sugerido_min: number | null;
  qtd_questoes: number; proxima_revisao: string | null; assunto_id: string | null; assuntos: { nome: string; disciplinas: { nome: string } } | null;
};

function ItemAtividade({ a, concursoId }: { a: Atividade; concursoId: string }) {
  const titulo = a.assuntos ? `${a.assuntos.disciplinas.nome}: ${a.assuntos.nome}` : TIPO[a.tipo];
  return (
    <li className={`rounded-xl border p-3 ${a.status === "concluida" ? "border-emerald-200 bg-emerald-50/40" : "border-slate-200 bg-white"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{TIPO[a.tipo]} · {STATUS[a.status]}</p>
          <p className="font-medium text-slate-900">{titulo}</p>
        </div>
        <p className="text-sm text-slate-600">
          {a.tempo_sugerido_min ? `${a.tempo_sugerido_min} min` : ""}
          {a.qtd_questoes ? ` · ${a.qtd_questoes} questões` : ""}
        </p>
      </div>
      {a.objetivo && <p className="mt-1 text-sm text-slate-700">{a.objetivo}</p>}
      {a.proxima_revisao && <p className="mt-1 text-xs text-slate-500">Próxima revisão: {formatarData(a.proxima_revisao)}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {a.assuntos && (a.tipo === "estudo" || a.tipo === "recuperacao" || a.tipo === "revisao") && (
          <Link
            href={`/concursos/${concursoId}/atividades/${a.id}`}
            aria-label={`${a.status === "concluida" ? "Ver resultado" : "Começar"}: ${titulo}`}
            className="rounded-md bg-indigo-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-800"
          >
            {a.status === "concluida" ? "Ver resultado" : "Começar"}
          </Link>
        )}
        {a.tipo === "reforco_aula" && a.assunto_id && (
          <Link href={`/concursos/${concursoId}/reforco/${a.assunto_id}`} aria-label={`Abrir a aula: ${titulo}`} className="rounded-md bg-indigo-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-800">
            Abrir a aula
          </Link>
        )}
        <StatusAtividade id={a.id} status={a.status} rotulo={titulo} />
      </div>
    </li>
  );
}

function ListaDias({ atividades, concursoId }: { atividades: Atividade[]; concursoId: string }) {
  const dias = [...new Set(atividades.map((a) => a.data))];
  return (
    <div className="flex flex-col gap-4">
      {dias.map((d) => {
        const lista = atividades.filter((a) => a.data === d);
        const questoes = lista.reduce((t, a) => t + a.qtd_questoes, 0);
        const minutos = lista.reduce((t, a) => t + (a.tempo_sugerido_min ?? 0), 0);
        return (
          <div key={d}>
            <h3 className="mb-2 text-sm font-semibold text-slate-800">
              {rotuloData(d)} <span className="font-normal text-slate-500">· {minutos} min{questoes ? ` · ${questoes} questões` : ""}</span>
            </h3>
            <ul className="flex flex-col gap-2">{lista.map((a) => <ItemAtividade key={a.id} a={a} concursoId={concursoId} />)}</ul>
          </div>
        );
      })}
    </div>
  );
}

export default async function PaginaPlano({ params }: PageProps<"/concursos/[id]/plano">) {
  await exigirUsuario();
  const { id } = await params;
  const supabase = await criarClienteServidor();
  const { data: c } = await supabase.from("concursos").select("id, nome, data_prova, horas_por_dia, dias_semana").eq("id", id).maybeSingle();
  if (!c) notFound();
  const [{ data: plano }, { data: diag }, { count: versoes }] = await Promise.all([
    supabase.from("planos").select("id, versao, created_at, motivo, parametros, avisos").eq("concurso_id", id).eq("ativo", true).maybeSingle(),
    supabase.from("diagnosticos").select("id").eq("concurso_id", id).not("concluido_em", "is", null).limit(1).maybeSingle(),
    supabase.from("planos").select("id", { count: "exact", head: true }).eq("concurso_id", id),
  ]);
  const hoje = hojeBrasil();
  const { data: ativs } = plano
    ? await supabase
        .from("atividades")
        .select("id, data, ordem, tipo, status, objetivo, tempo_sugerido_min, qtd_questoes, proxima_revisao, assunto_id, assuntos(nome, disciplinas(nome))")
        .eq("plano_id", plano.id)
        .order("data")
        .order("ordem")
    : { data: null };
  const atividades = (ativs ?? []) as unknown as Atividade[];
  const p = (plano?.parametros ?? {}) as {
    data_prova?: string | null; provisorio?: boolean; fim?: string; resumo?: { baterias: number; questoes: number; diasDeEstudo: number; revisoes: number };
    cobertura?: { priorizados: string[]; reduzidos: string[]; naoEstudados: string[] }; sugestoes?: string[]; fonte_prioridade?: string;
  };
  const dataMudou = plano && (p.data_prova ?? null) !== (c.data_prova ?? null);
  const faltam = c.data_prova ? diasEntre(hoje, c.data_prova) : null;
  const fase = faseDoDia(faltam);
  const deHoje = atividades.filter((a) => a.data === hoje);
  const atrasadas = atividades.filter((a) => a.data < hoje && a.status === "pendente");
  const proximas = atividades.filter((a) => a.data > hoje && diasEntre(hoje, a.data) <= 14);
  const depois = atividades.filter((a) => diasEntre(hoje, a.data) > 14);

  // Nomes dos assuntos para a cobertura
  const idsCobertura = [...(p.cobertura?.naoEstudados ?? []), ...(p.cobertura?.reduzidos ?? [])];
  const { data: nomes } = idsCobertura.length
    ? await supabase.from("assuntos").select("id, nome").in("id", idsCobertura)
    : { data: [] as { id: string; nome: string }[] };
  const nome = new Map((nomes ?? []).map((n) => [n.id, n.nome]));

  return (
    <section className="flex flex-col gap-5">
      <div>
        <Link href={`/concursos/${id}`} className="text-sm text-indigo-700 underline">← {c.nome}</Link>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">Plano de estudos</h1>
        <p className="text-slate-600">
          Montado com a data da prova, o seu tempo disponível, a prioridade dos assuntos e o seu desempenho. Cada assunto do dia tem uma bateria de 10 questões.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        {!plano && !diag && (
          <div className="mb-3"><Aviso tipo="info">Dica: faça o <Link href={`/concursos/${id}/diagnostico`} className="underline">diagnóstico inicial</Link> antes, para o plano dar mais atenção ao que você sabe menos. Sem ele, usamos o nível que você informou no cadastro.</Aviso></div>
        )}
        {dataMudou && <div className="mb-3"><Aviso tipo="erro">A data da prova mudou depois que este plano foi gerado. Recalcule o plano para usar a nova data.</Aviso></div>}
        {plano && (
          <p className="mb-3 text-sm text-slate-600">
            Versão {plano.versao} de {versoes}, gerada em {new Date(plano.created_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}
            {plano.motivo ? ` (${plano.motivo})` : ""}. Recalcular cria uma nova versão; o que você já fez continua salvo.
          </p>
        )}
        <BotaoPlano concursoId={id} existe={!!plano} />
      </div>

      {plano && (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Dias até a prova", faltam === null ? "Data não definida" : String(Math.max(0, faltam))],
              ["Fase atual", fase ? NOME_FASE[fase] : "—"],
              ["Baterias no plano", String(p.resumo?.baterias ?? 0)],
              ["Questões no plano", String(p.resumo?.questoes ?? 0)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl border border-slate-200 bg-white p-3">
                <dt className="text-xs text-slate-500">{k}</dt>
                <dd className="text-lg font-semibold text-slate-900">{v}</dd>
              </div>
            ))}
          </dl>
          {fase && <p className="text-sm text-slate-700">{DESCRICAO_FASE[fase]}</p>}

          <div className="flex flex-col gap-2">
            {(plano.avisos as string[]).map((a) => <Aviso key={a} tipo="info">{a}</Aviso>)}
            {(p.sugestoes ?? []).map((s) => <Aviso key={s} tipo="info">Sugestão: {s}</Aviso>)}
          </div>

          {(p.cobertura?.naoEstudados.length || p.cobertura?.reduzidos.length) ? (
            <details className="rounded-2xl border border-slate-200 bg-white p-5">
              <summary className="cursor-pointer font-medium text-slate-900">Cobertura do edital</summary>
              <div className="mt-3 grid gap-4 text-sm sm:grid-cols-2">
                <div>
                  <p className="font-medium text-slate-800">Sem bateria neste plano ({p.cobertura.naoEstudados.length})</p>
                  <ul className="mt-1 list-disc pl-5 text-slate-700">{p.cobertura.naoEstudados.map((x) => <li key={x}>{nome.get(x) ?? "Assunto removido"}</li>)}</ul>
                </div>
                <div>
                  <p className="font-medium text-slate-800">Cobertura reduzida ({p.cobertura.reduzidos.length})</p>
                  <ul className="mt-1 list-disc pl-5 text-slate-700">{p.cobertura.reduzidos.map((x) => <li key={x}>{nome.get(x) ?? "Assunto removido"}</li>)}</ul>
                </div>
              </div>
            </details>
          ) : null}

          <div className="rounded-2xl border border-indigo-200 bg-white p-5">
            <h2 className="mb-3 text-lg font-semibold text-slate-900">O que estudar hoje</h2>
            {deHoje.length ? <ListaDias concursoId={id} atividades={deHoje} /> : <p className="text-sm text-slate-600">Nada programado para hoje.</p>}
            <p className="mt-3 text-xs text-slate-500">Clique em “Começar” para fazer a bateria de 10 questões no sistema. Revisões e descanso você marca à mão.</p>
          </div>

          {atrasadas.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-white p-5">
              <h2 className="mb-1 text-lg font-semibold text-slate-900">Atividades passadas sem marcação ({atrasadas.length})</h2>
              <p className="mb-3 text-sm text-slate-600">Sem problema: marque o que fez e recalcule o plano para redistribuir o restante.</p>
              <ListaDias concursoId={id} atividades={atrasadas} />
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 text-lg font-semibold text-slate-900">Próximos 14 dias</h2>
            {proximas.length ? <ListaDias concursoId={id} atividades={proximas} /> : <p className="text-sm text-slate-600">Nada programado.</p>}
            {depois.length > 0 && (
              <details className="mt-4">
                <summary className="cursor-pointer text-sm font-medium text-indigo-700">Ver o restante do plano ({depois.length} atividades)</summary>
                <div className="mt-3"><ListaDias concursoId={id} atividades={depois} /></div>
              </details>
            )}
          </div>
        </>
      )}
    </section>
  );
}
