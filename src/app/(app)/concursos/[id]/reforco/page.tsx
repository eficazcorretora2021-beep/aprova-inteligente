import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/auth/sessao";
import { classificarDominio, PARAMETROS_DOMINIO, type NivelReforco } from "@/lib/desempenho/dominio";

export const metadata: Metadata = { title: "Reforço | Aprova Inteligente" };

const ROTULO: Record<NivelReforco, string> = {
  intensivo: "Reforço intensivo (abaixo de 40%)",
  complementar: "Reforço complementar (40% a 59%)",
  acompanhar: "Acompanhar (60% a 74%)",
  manter: "Manter exercícios (75% ou mais)",
};
const ORDEM: NivelReforco[] = ["intensivo", "complementar", "acompanhar", "manter"];

export default async function PaginaReforco({ params }: PageProps<"/concursos/[id]/reforco">) {
  await exigirUsuario();
  const { id } = await params;
  const supabase = await criarClienteServidor();
  const { data: c } = await supabase.from("concursos").select("id, nome").eq("id", id).maybeSingle();
  if (!c) notFound();
  const [{ data: assuntos }, { data: desemp }] = await Promise.all([
    supabase.from("assuntos").select("id, nome, disciplinas!inner(nome, concurso_id)").eq("disciplinas.concurso_id", id).order("ordem"),
    supabase.from("desempenho_assuntos").select("assunto_id, total_respondidas, total_acertos, sessoes"),
  ]);
  const d = new Map((desemp ?? []).map((x) => [x.assunto_id, x]));
  const linhas = (assuntos ?? []).map((a) => {
    const h = d.get(a.id);
    const hist = { respondidas: h?.total_respondidas ?? 0, acertos: h?.total_acertos ?? 0, sessoes: h?.sessoes ?? 0 };
    return { id: a.id, nome: a.nome, disciplina: (a.disciplinas as unknown as { nome: string }).nome, hist, cl: classificarDominio(hist) };
  });
  const comDados = linhas.filter((l) => l.hist.respondidas > 0).sort((a, b) => (a.cl.percentual ?? 0) - (b.cl.percentual ?? 0));
  const semDados = linhas.filter((l) => l.hist.respondidas === 0);
  const grupo = (n: NivelReforco) => comDados.filter((l) => (l.cl.reforco ?? (l.cl.percentual! < 40 ? "intensivo" : l.cl.percentual! < 60 ? "complementar" : l.cl.percentual! < 75 ? "acompanhar" : "manter")) === n);

  return (
    <section className="flex flex-col gap-5">
      <div>
        <Link href={`/concursos/${id}`} className="text-sm text-indigo-700 underline">← {c.nome}</Link>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">Reforço</h1>
        <p className="text-slate-600">
          Assuntos em que você está com mais dificuldade, pelo percentual de acertos. Em cada um você encontra aulas gratuitas do YouTube, mapa mental e áudio de reforço.
          Com menos de {PARAMETROS_DOMINIO.minimoRespostas} respostas a classificação ainda não é confiável.
        </p>
      </div>
      {!comDados.length && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-700">
          Você ainda não respondeu questões neste concurso. Faça o <Link href={`/concursos/${id}/diagnostico`} className="underline">diagnóstico</Link> ou as baterias do <Link href={`/concursos/${id}/plano`} className="underline">plano</Link>.
        </div>
      )}
      {ORDEM.map((n) => {
        const lista = grupo(n);
        if (!lista.length) return null;
        return (
          <div key={n} className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 text-lg font-semibold text-slate-900">{ROTULO[n]}</h2>
            <ul className="flex flex-col gap-2">
              {lista.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">{l.disciplina}</p>
                    <p className="font-medium text-slate-900 break-words">{l.nome}</p>
                    <p className="text-sm text-slate-600">
                      {l.hist.acertos} de {l.hist.respondidas} ({l.cl.percentual}%){l.cl.confiancaBaixa ? " · poucas respostas, confiança baixa" : ""}
                    </p>
                  </div>
                  <Link href={`/concursos/${id}/reforco/${l.id}`} aria-label={`Abrir reforço: ${l.nome}`} className="rounded-lg bg-indigo-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-800">
                    Abrir reforço
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {semDados.length > 0 && (
        <details className="rounded-2xl border border-slate-200 bg-white p-5">
          <summary className="cursor-pointer font-medium text-slate-900">Assuntos ainda sem questões respondidas ({semDados.length})</summary>
          <ul className="mt-3 flex flex-col gap-1 text-sm">
            {semDados.map((l) => (
              <li key={l.id}><Link href={`/concursos/${id}/reforco/${l.id}`} className="text-indigo-700 underline">{l.disciplina}: {l.nome}</Link></li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
