import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/auth/sessao";
import { Aviso } from "@/components/formulario";
import { Autoavaliacao } from "@/components/diagnostico/autoavaliacao";
import { QuestaoDiagnostico } from "@/components/diagnostico/questao-diagnostico";
import { BotaoAcao } from "@/components/diagnostico/botoes-diagnostico";
import { ROTULO_STATUS } from "@/lib/desempenho/rotulos";
import { ROTULO_AUTOAVALIACAO, type Autoavaliacao as Nivel } from "@/lib/desempenho/dominio";
import type { ResultadoDiagnostico } from "@/lib/diagnostico/selecionar";

export const metadata: Metadata = { title: "Diagnóstico | Aprova Inteligente" };

const pct = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);

export default async function PaginaDiagnostico({ params }: PageProps<"/concursos/[id]/diagnostico">) {
  await exigirUsuario();
  const { id } = await params;
  const supabase = await criarClienteServidor();
  const { data: c } = await supabase.from("concursos").select("id, nome").eq("id", id).maybeSingle();
  if (!c) notFound();
  const [{ data: disciplinas }, { data: diag }] = await Promise.all([
    supabase.from("disciplinas").select("id, nome").eq("concurso_id", id).order("ordem"),
    supabase.from("diagnosticos").select("id, autoavaliacao, questoes, concluido_em, resultado").eq("concurso_id", id).order("iniciado_em", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const aberto = diag && !diag.concluido_em ? diag : null;
  const concluido = diag?.concluido_em ? diag : null;
  const auto = (diag?.autoavaliacao ?? {}) as Record<string, Nivel>;

  let atual: { id: string; enunciado: string; tipo: string; alternativas: { letra: string; texto: string }[] } | null = null;
  let respondidas = 0;
  const lista = (aberto?.questoes ?? []) as string[];
  if (aberto && lista.length) {
    const { data: resp } = await supabase.from("respostas").select("questao_id").eq("diagnostico_id", aberto.id);
    const feitas = new Set((resp ?? []).map((r) => r.questao_id));
    respondidas = lista.filter((q) => feitas.has(q)).length;
    const proxima = lista.find((q) => !feitas.has(q));
    if (proxima) {
      // Sem o gabarito: só o que a pessoa precisa ver
      const { data: q } = await supabase.from("questoes").select("id, enunciado, tipo, alternativas").eq("id", proxima).maybeSingle();
      if (q) atual = { id: q.id, enunciado: q.enunciado, tipo: q.tipo, alternativas: (q.alternativas as { letra: string; texto: string }[] | null) ?? [] };
    }
  }
  const resultado = concluido?.resultado as ResultadoDiagnostico | null;

  return (
    <section className="flex flex-col gap-5">
      <div>
        <Link href={`/concursos/${id}`} className="text-sm text-indigo-700 underline">← {c.nome}</Link>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">Diagnóstico inicial</h1>
        <p className="text-slate-600">
          Mostra de onde você está partindo em cada disciplina. O resultado ajusta o plano de estudos: o que você sabe menos recebe mais atenção.
        </p>
      </div>

      {!disciplinas?.length ? (
        <Aviso tipo="info">Cadastre as disciplinas do edital antes do diagnóstico. <Link href={`/concursos/${id}/conteudo`} className="underline">Ir para o conteúdo programático</Link></Aviso>
      ) : (
        <>
          {resultado && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="mb-1 text-lg font-semibold text-slate-900">Resultado do último diagnóstico</h2>
              <p className="mb-3 text-sm text-slate-600">
                {resultado.respondidas
                  ? `${resultado.acertos} acerto(s) em ${resultado.respondidas} questão(ões): ${pct(resultado.percentual)}.`
                  : "Diagnóstico feito só com a autoavaliação."}
              </p>
              {resultado.avisos.map((a) => <div key={a} className="mb-2"><Aviso tipo="info">{a}</Aviso></div>)}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead><tr className="text-slate-500"><th className="py-1 font-medium">Disciplina</th><th className="py-1 font-medium">Autoavaliação</th><th className="py-1 font-medium">Acertos</th><th className="py-1 font-medium">Situação</th></tr></thead>
                  <tbody>
                    {(disciplinas ?? []).map((d) => {
                      const r = resultado.disciplinas.find((x) => x.id === d.id);
                      return (
                        <tr key={d.id} className="border-t border-slate-100 text-slate-800">
                          <td className="py-2">{d.nome}</td>
                          <td className="py-2">{auto[d.id] ? ROTULO_AUTOAVALIACAO[auto[d.id]] : "—"}</td>
                          <td className="py-2">{r ? `${r.acertos} de ${r.respondidas} (${pct(r.percentual)})` : "—"}</td>
                          <td className="py-2">{r ? `${ROTULO_STATUS[r.classificacao.status]}${r.classificacao.confiancaBaixa ? " (poucas questões)" : ""}` : "Sem questões"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="mt-4 flex flex-wrap gap-3">
                <Link href={`/concursos/${id}/plano`} className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800">Ir para o plano de estudos</Link>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="mb-1 text-lg font-semibold text-slate-900">1. Autoavaliação {concluido && "(para um novo diagnóstico)"}</h2>
            <p className="mb-3 text-sm text-slate-600">Como você se sente em cada disciplina? Seja sincero(a): isso só ajusta o seu plano.</p>
            <Autoavaliacao concursoId={id} disciplinas={disciplinas} valores={auto} />
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="mb-1 text-lg font-semibold text-slate-900">2. Questões de diagnóstico</h2>
            {atual && aberto ? (
              <QuestaoDiagnostico diagnosticoId={aberto.id} questao={{ ...atual, numero: respondidas + 1, total: lista.length }} />
            ) : aberto && lista.length ? (
              <Aviso tipo="sucesso">Você respondeu às {lista.length} questões. Conclua o diagnóstico abaixo.</Aviso>
            ) : (
              <>
                <p className="mb-3 text-sm text-slate-600">
                  Até 5 questões por disciplina, tiradas das provas anteriores com gabarito que você cadastrou. Você vê o resultado no final.
                </p>
                <BotaoAcao rotulo="Começar as questões" tipo="iniciar" id={id} />
              </>
            )}
          </div>

          {aberto && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="mb-1 text-lg font-semibold text-slate-900">3. Concluir</h2>
              <p className="mb-3 text-sm text-slate-600">
                {lista.length && respondidas < lista.length
                  ? `Você respondeu ${respondidas} de ${lista.length}. Pode concluir agora, mas quanto mais questões, melhor o resultado.`
                  : "Conclua para atualizar o seu desempenho e usar no plano."}
              </p>
              <BotaoAcao rotulo="Concluir diagnóstico" tipo="concluir" id={aberto.id} secundario={lista.length > 0 && respondidas < lista.length} />
            </div>
          )}
          {!aberto && !concluido && <p className="text-sm text-slate-500">Salve a autoavaliação ou comece as questões para iniciar o diagnóstico.</p>}
        </>
      )}
    </section>
  );
}
