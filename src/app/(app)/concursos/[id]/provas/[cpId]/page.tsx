import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/auth/sessao";
import { SeletorAssunto } from "@/components/provas/seletor-assunto";

export const metadata: Metadata = { title: "Questões da prova | Aprova Inteligente" };

const GABARITO: Record<string, string> = {
  definitivo: "Gabarito definitivo",
  preliminar: "Só gabarito preliminar",
  divergente: "Gabarito alterado",
  anulada: "Anulada",
  desconhecido: "Sem gabarito",
};

export default async function PaginaQuestoesProva({ params }: PageProps<"/concursos/[id]/provas/[cpId]">) {
  await exigirUsuario();
  const { id, cpId } = await params;
  const supabase = await criarClienteServidor();
  const { data: cp } = await supabase.from("concurso_provas").select("id, nome, concurso_id").eq("id", cpId).eq("concurso_id", id).maybeSingle();
  if (!cp) notFound();

  const [{ data: questoes }, { data: disciplinas }] = await Promise.all([
    supabase
      .from("questoes")
      .select("id, numero_na_prova, enunciado, alternativas, gabarito, gabarito_status, gabarito_observacao, questao_assuntos(assunto_id, metodo)")
      .eq("concurso_prova_id", cpId)
      .order("numero_na_prova"),
    supabase.from("disciplinas").select("nome, assuntos(id, nome, parent_id, ordem)").eq("concurso_id", id).order("ordem"),
  ]);
  const opcoes = (disciplinas ?? []).map((d) => ({
    disciplina: d.nome,
    assuntos: (d.assuntos as { id: string; nome: string; parent_id: string | null; ordem: number }[])
      .filter((a) => !a.parent_id)
      .sort((a, b) => a.ordem - b.ordem),
  }));
  const semAssunto = (questoes ?? []).filter((q) => !(q.questao_assuntos as { assunto_id: string | null }[])[0]?.assunto_id).length;

  return (
    <section className="flex flex-col gap-4">
      <div>
        <Link href={`/concursos/${id}/provas`} className="text-sm text-indigo-700 underline">← Provas anteriores</Link>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">{cp.nome}</h1>
        <p className="text-slate-600">
          {questoes?.length ?? 0} questões · {semAssunto} sem assunto. A classificação automática é por palavras-chave; corrija quando necessário.
        </p>
      </div>
      <ol className="flex flex-col gap-3">
        {(questoes ?? []).map((q) => {
          const qa = (q.questao_assuntos as { assunto_id: string | null; metodo: string }[])[0];
          const alts = (q.alternativas as { letra: string; texto: string }[] | null) ?? [];
          return (
            <li key={q.id} className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-sm font-semibold text-slate-900">Questão {q.numero_na_prova}</p>
              <p className="mt-1 text-sm text-slate-800">{q.enunciado}</p>
              {alts.length > 0 && (
                <ul className="mt-2 text-sm text-slate-700">
                  {alts.map((a) => (
                    <li key={a.letra} className={a.letra === q.gabarito ? "font-semibold text-emerald-800" : ""}>({a.letra}) {a.texto}</li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-xs text-slate-600">
                {GABARITO[q.gabarito_status]}
                {q.gabarito ? `: ${q.gabarito}` : ""}
                {q.gabarito_observacao ? ` · ${q.gabarito_observacao}` : ""}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <span className="text-slate-600">Assunto{qa?.metodo === "usuario" ? " (definido por você)" : ""}:</span>
                <SeletorAssunto concursoId={id} questaoId={q.id} atual={qa?.assunto_id ?? null} opcoes={opcoes} numero={q.numero_na_prova} />
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
