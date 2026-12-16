import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/auth/sessao";
import { Aviso } from "@/components/formulario";
import { formatarData } from "@/lib/datas";
import { obterProvedorIA } from "@/lib/ia/config";
import { MENSAGEM_SEM_IA } from "@/lib/ia/executar";
import { ROTULO_TIPO_ERRO, validarMaterial, type TipoErro } from "@/lib/ia/prompts";
import { precisaRecuperacao, resumirBateria, tamanhoDaAtividade } from "@/lib/questoes/bateria";
import { QuestaoBateria, type QuestaoTela } from "@/components/bateria/questao-bateria";
import { ProfessorErro } from "@/components/bateria/professor-erro";
import { VerMaterial } from "@/components/bateria/material";
import { formatarTempo, rotuloOrigem, textoResposta } from "@/lib/questoes/origem";
import {
  BotaoExplicacaoAssunto, BotaoFinalizar, BotaoMontarBateria, BotaoRecuperacao, BotaoReportar,
} from "@/components/bateria/acoes-bateria";

export const metadata: Metadata = { title: "Bateria de questões | Aprova Inteligente" };

type QuestaoBanco = {
  id: string; enunciado: string; tipo: string; origem: "oficial" | "adaptada" | "inedita_ia";
  alternativas: { letra: string; texto: string }[] | null; ano: number | null; provas: { nome: string; ano: number | null } | null;
};
type Resposta = { id: string; questao_id: string; resposta: string; correta: boolean; tempo_segundos: number | null; tipo_erro: string | null };


export default async function PaginaAtividade({ params }: PageProps<"/concursos/[id]/atividades/[atividadeId]">) {
  await exigirUsuario();
  const { id, atividadeId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(atividadeId)) notFound();
  const supabase = await criarClienteServidor();
  const { data: a } = await supabase
    .from("atividades")
    .select("id, tipo, status, data, objetivo, assunto_id, plano_id, origem_atividade_id, assuntos(nome, disciplinas(nome)), planos!inner(concurso_id, ativo, concursos(nome))")
    .eq("id", atividadeId)
    .maybeSingle();
  const plano = a?.planos as unknown as { concurso_id: string; ativo: boolean; concursos: { nome: string } } | undefined;
  if (!a || !plano || plano.concurso_id !== id || !a.assunto_id || !["estudo", "recuperacao", "revisao"].includes(a.tipo)) notFound();
  const TAMANHO = tamanhoDaAtividade(a.tipo);
  const ehRevisao = a.tipo === "revisao";
  const assunto = a.assuntos as unknown as { nome: string; disciplinas: { nome: string } };

  const [{ data: bat }, { data: resp }, { data: mats }, { data: recup }] = await Promise.all([
    supabase
      .from("bateria_questoes")
      .select("ordem, questoes(id, enunciado, tipo, origem, alternativas, ano, provas(nome, ano))")
      .eq("atividade_id", atividadeId)
      .order("ordem"),
    supabase.from("respostas").select("id, questao_id, resposta, correta, tempo_segundos, tipo_erro").eq("atividade_id", atividadeId),
    supabase.from("materiais").select("tipo, conteudo, atividade_id, created_at").eq("assunto_id", a.assunto_id).order("created_at", { ascending: false }).limit(20),
    supabase.from("atividades").select("id").eq("origem_atividade_id", atividadeId).maybeSingle(),
  ]);
  const questoes = (bat ?? []).map((b) => b.questoes as unknown as QuestaoBanco);
  const respostas = (resp ?? []) as Resposta[];
  const porQuestao = new Map(respostas.map((r) => [r.questao_id, r]));
  const proxima = questoes.find((q) => !porQuestao.has(q.id));
  const indiceProxima = proxima ? questoes.indexOf(proxima) : -1;

  // Gabarito e comentário só das questões já respondidas
  const respondidasIds = questoes.filter((q) => porQuestao.has(q.id)).map((q) => q.id);
  const { data: gabs } = respondidasIds.length
    ? await supabase.from("questoes").select("id, gabarito, comentario").in("id", respondidasIds)
    : { data: [] as { id: string; gabarito: string | null; comentario: string | null }[] };
  const gabarito = new Map((gabs ?? []).map((g) => [g.id, g]));

  const explicacao = (mats ?? []).find((m) => m.tipo === "explicacao");
  const materialExplicacao = explicacao ? validarMaterial(explicacao.conteudo) : null;
  const aula = (mats ?? []).find((m) => m.tipo === "recuperacao" && m.atividade_id === atividadeId);
  const materialAula = aula ? validarMaterial(aula.conteudo) : null;

  // Comparação antes/depois na recuperação
  let antes: ReturnType<typeof resumirBateria> | null = null;
  if (a.origem_atividade_id) {
    const { data: orig } = await supabase.from("respostas").select("correta, tempo_segundos").eq("atividade_id", a.origem_atividade_id);
    if (orig?.length) antes = resumirBateria(orig);
  }
  // Bateria depois de uma aula do YouTube: compara com o desempenho registrado na recomendação
  const { data: recAula } = await supabase.from("aulas_recomendadas").select("percentual_antes").eq("atividade_questoes_id", atividadeId).maybeSingle();
  const antesAula = recAula?.percentual_antes === null || recAula?.percentual_antes === undefined ? null : Number(recAula.percentual_antes);

  const { data: proxRev } = await supabase
    .from("atividades")
    .select("data")
    .eq("plano_id", a.plano_id)
    .eq("assunto_id", a.assunto_id)
    .eq("tipo", "revisao")
    .eq("status", "pendente")
    .gt("data", a.data)
    .order("data")
    .limit(1)
    .maybeSingle();
  const iaDisponivel = obterProvedorIA() !== null;
  const concluida = a.status === "concluida";
  const resumo = resumirBateria(respostas);
  const tempoTotal = respostas.reduce((t, r) => t + (r.tempo_segundos ?? 0), 0);
  const titulo = `${assunto.disciplinas.nome}: ${assunto.nome}`;

  return (
    <section className="flex flex-col gap-5">
      <div>
        <Link href={`/concursos/${id}/plano`} className="text-sm text-indigo-700 underline">← Plano de estudos</Link>
        <p className="mt-2 text-xs font-medium uppercase tracking-wide text-slate-500">
          {a.tipo === "recuperacao" ? "Recuperação" : ehRevisao ? "Revisão" : "Estudo"} · {formatarData(a.data)} · {plano.concursos.nome}
        </p>
        <h1 className="text-2xl font-semibold text-slate-900 break-words">{titulo}</h1>
        {a.objetivo && <p className="mt-1 text-slate-600">{a.objetivo}</p>}
      </div>

      {!plano.ativo && <Aviso tipo="info">Esta atividade é de uma versão antiga do plano. Você pode ver o que fez, mas siga o plano atual.</Aviso>}
      {!iaDisponivel && (
        <Aviso tipo="info">
          {MENSAGEM_SEM_IA} Enquanto isso, as baterias usam só as questões das provas que você cadastrou, e o professor não está disponível.
        </Aviso>
      )}

      {materialAula && (
        <div className="rounded-2xl border border-violet-200 bg-white p-5">
          <VerMaterial material={materialAula} titulo="Aula de recuperação · focada nos seus erros" />
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        {materialExplicacao ? (
          <details>
            <summary className="cursor-pointer font-medium text-slate-900">Explicação do assunto (professor)</summary>
            <div className="mt-3"><VerMaterial material={materialExplicacao} titulo="Explicação do assunto" /></div>
          </details>
        ) : iaDisponivel ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-slate-700">Quer ler uma explicação curta do assunto antes das questões?</p>
            <BotaoExplicacaoAssunto atividadeId={atividadeId} />
          </div>
        ) : (
          <p className="text-sm text-slate-600">A explicação do assunto fica disponível quando o professor com IA estiver configurado.</p>
        )}
      </div>

      <div className="rounded-2xl border border-indigo-200 bg-white p-5">
        <h2 className="mb-3 text-lg font-semibold text-slate-900">{ehRevisao ? "Questões de revisão" : "Bateria de questões"}</h2>
        {questoes.length === 0 && !concluida && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-slate-700">
              {ehRevisao ? "Revisão rápida: " : ""}São {TAMANHO} questões deste assunto, uma por vez, com correção na hora.{ehRevisao ? " Primeiro voltam questões que você errou. " : " "}Usamos primeiro questões das suas provas cadastradas
              {iaDisponivel ? " e completamos com questões inéditas criadas por IA para treino (sempre identificadas)." : "."}
            </p>
            <BotaoMontarBateria atividadeId={atividadeId} parcial={false} tamanho={TAMANHO} />
          </div>
        )}
        {questoes.length === 0 && concluida && <p className="text-sm text-slate-600">Esta atividade foi marcada como concluída sem questões no sistema.</p>}

        {questoes.length > 0 && questoes.length < TAMANHO && !concluida && (
          <div className="mb-4 flex flex-col gap-2">
            <Aviso tipo="info">
              Bateria incompleta: {questoes.length} de {TAMANHO} questões. Faltam questões deste assunto no banco. Cadastre provas anteriores
              {iaDisponivel ? " ou tente completar de novo." : " ou configure o professor com IA."}
            </Aviso>
            <BotaoMontarBateria atividadeId={atividadeId} parcial tamanho={TAMANHO} />
          </div>
        )}

        {!concluida && proxima && (
          <QuestaoBateria
            key={proxima.id}
            atividadeId={atividadeId}
            numero={indiceProxima + 1}
            total={questoes.length}
            questao={{
              id: proxima.id,
              enunciado: proxima.enunciado,
              tipo: proxima.tipo,
              alternativas: proxima.alternativas ?? [],
              origemRotulo: rotuloOrigem(proxima).rotulo,
              origemAviso: rotuloOrigem(proxima).aviso,
            } satisfies QuestaoTela}
          />
        )}

        {!concluida && respostas.length > 0 && (
          <div className={proxima ? "mt-6 border-t border-slate-200 pt-4" : ""}>
            {!proxima && <p className="mb-3 text-sm text-slate-700">Você respondeu todas as questões. Finalize para registrar o resultado no seu desempenho.</p>}
            <BotaoFinalizar atividadeId={atividadeId} completa={!proxima} />
          </div>
        )}

        {concluida && respostas.length > 0 && (
          <div className="flex flex-col gap-4">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["Acertos", `${resumo.acertos} de ${resumo.respondidas}`],
                ["Aproveitamento", `${resumo.percentual ?? 0}%`],
                ["Tempo total", formatarTempo(tempoTotal)],
                ["Tempo médio", resumo.tempoMedio !== null ? formatarTempo(resumo.tempoMedio) : "—"],
              ].map(([k, v]) => (
                <div key={k} className="rounded-xl border border-slate-200 p-3">
                  <dt className="text-xs text-slate-500">{k}</dt>
                  <dd className="text-lg font-semibold text-slate-900">{v}</dd>
                </div>
              ))}
            </dl>
            {antes && (
              <Aviso tipo={(resumo.percentual ?? 0) > (antes.percentual ?? 0) ? "sucesso" : "info"}>
                Antes da recuperação: {antes.acertos} de {antes.respondidas} ({antes.percentual}%). Agora: {resumo.acertos} de {resumo.respondidas} ({resumo.percentual}%).
                {(resumo.percentual ?? 0) > (antes.percentual ?? 0) ? " Você melhorou!" : " Continue revisando este assunto; ele voltará nas próximas revisões."}
              </Aviso>
            )}
            {plano.ativo && (
              <p className="text-sm text-slate-700">
                {proxRev ? `Próxima revisão deste assunto: ${formatarData(proxRev.data)} (o intervalo se ajusta ao seu resultado).` : "Não há outra revisão deste assunto programada antes da prova."}
              </p>
            )}
            {!antes && antesAula !== null && (
              <Aviso tipo={(resumo.percentual ?? 0) > antesAula ? "sucesso" : "info"}>
                Antes da aula: {antesAula}% de acertos neste assunto. Depois da aula: {resumo.percentual}%.
                {(resumo.percentual ?? 0) > antesAula ? " Você melhorou!" : " Continue praticando; o assunto volta nas revisões."}
              </Aviso>
            )}
            {(resumo.percentual ?? 100) < 75 && (
              <Link href={`/concursos/${id}/reforco/${a.assunto_id}`} className="self-start text-sm font-medium text-indigo-700 underline">
                Reforço deste assunto: aulas gratuitas, mapa mental e áudio
              </Link>
            )}
            {a.tipo !== "recuperacao" && precisaRecuperacao(resumo) && (
              <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                <p className="text-sm text-slate-800">
                  Seu aproveitamento ficou abaixo de 60%. A recuperação traz uma aula focada nos seus erros e uma nova bateria de 10 questões para comparar.
                </p>
                {recup ? (
                  <Link href={`/concursos/${id}/atividades/${recup.id}`} className="self-start font-medium text-indigo-700 underline">Abrir a recuperação</Link>
                ) : plano.ativo ? (
                  <BotaoRecuperacao atividadeId={atividadeId} concursoId={id} />
                ) : null}
              </div>
            )}
          </div>
        )}
      </div>

      {respostas.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 text-lg font-semibold text-slate-900">Revisão das respostas</h2>
          <ol className="flex flex-col gap-4">
            {questoes.filter((q) => porQuestao.has(q.id)).map((q) => {
              const r = porQuestao.get(q.id)!;
              const g = gabarito.get(q.id);
              const o = rotuloOrigem(q);
              return (
                <li key={q.id} className={`flex flex-col gap-2 rounded-xl border p-3 ${r.correta ? "border-emerald-200" : "border-red-200"}`}>
                  <p className="text-xs text-slate-500">{o.rotulo}</p>
                  <p className="line-clamp-4 whitespace-pre-line break-words text-sm text-slate-900">{q.enunciado}</p>
                  <p className="text-sm">
                    <span className={r.correta ? "text-emerald-800" : "text-red-800"}>{r.correta ? "Acertou" : "Errou"}</span>
                    {" · "}Sua resposta: {textoResposta(q.tipo, r.resposta)} · Gabarito: {textoResposta(q.tipo, g?.gabarito ?? "?")}
                    {r.tipo_erro && ROTULO_TIPO_ERRO[r.tipo_erro as TipoErro] ? ` · Tipo de erro: ${ROTULO_TIPO_ERRO[r.tipo_erro as TipoErro]}` : ""}
                  </p>
                  {g?.comentario && <p className="whitespace-pre-line text-sm text-slate-700">{g.comentario}</p>}
                  {!r.correta && iaDisponivel && <ProfessorErro respostaId={r.id} />}
                  <BotaoReportar questaoId={q.id} />
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}
