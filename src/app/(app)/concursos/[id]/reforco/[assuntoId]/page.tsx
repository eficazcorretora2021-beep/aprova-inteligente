import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirUsuario } from "@/lib/auth/sessao";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { Aviso } from "@/components/formulario";
import { carregarAssunto } from "@/lib/reforco/contexto";
import { atualizarAulasVencidas } from "@/lib/reforco/aulas";
import { obterProvedorIA, obterProvedorVoz } from "@/lib/ia/config";
import { MENSAGEM_SEM_IA } from "@/lib/ia/executar";
import { validarMapaMental, validarRoteiro } from "@/lib/ia/prompts-reforco";
import { obterProvedorYoutube, MENSAGEM_SEM_YOUTUBE } from "@/lib/youtube/config";
import { dadosVencidos } from "@/lib/youtube/recomendar";
import { AcoesAula, BotaoAudio, BotaoMapa, BotaoRecomendar, PlayerYoutube } from "@/components/reforco/botoes";
import { VerMapa } from "@/components/reforco/mapa";

export const metadata: Metadata = { title: "Reforço do assunto | Aprova Inteligente" };
// Gerar o roteiro e o áudio com IA pode levar mais de um minuto.
export const maxDuration = 300;

const ROTULO_REFORCO = {
  intensivo: "Reforço intensivo",
  complementar: "Reforço complementar",
  acompanhar: "Acompanhar e reforçar pontos específicos",
  manter: "Manter exercícios e revisões",
} as const;
const NIVEL = { iniciante: "Indicada para iniciantes", intermediario: "Nível intermediário", avancado: "Nível avançado" } as const;
const NOTA = { 1: "Não ajudou", 2: "Ajudou pouco", 3: "Ajudou um pouco", 4: "Ajudou", 5: "Ajudou muito" } as const;

const formatarDuracao = (s: number | null) => (s ? (s < 60 ? `${s} s` : s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.round(s / 60)} min`) : "não informada");
const dataBR = (d: string | null) => (d ? new Date(d).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "não informada");

type Aula = {
  id: string; youtube_video_id: string; titulo: string | null; canal_nome: string | null; canal_id: string | null; duracao_segundos: number | null;
  publicado_em: string | null; url: string; incorporavel: boolean | null; disponivel: boolean; verificado_em: string | null;
};

export default async function PaginaReforcoAssunto({ params }: PageProps<"/concursos/[id]/reforco/[assuntoId]">) {
  await exigirUsuario();
  const { id, assuntoId } = await params;
  const ctx = await carregarAssunto(assuntoId);
  if (!ctx || ctx.concursoId !== id) notFound();
  const { supabase } = ctx;

  const selecionarRecs = () =>
    supabase
      .from("aulas_recomendadas")
      .select("id, status, motivo, nivel, assistida_em, avaliacao_utilidade, percentual_antes, percentual_depois, atividade_aula_id, atividade_questoes_id, created_at, aulas(id, youtube_video_id, titulo, canal_nome, canal_id, duracao_segundos, publicado_em, url, incorporavel, disponivel, verificado_em)")
      .eq("assunto_id", assuntoId)
      .order("created_at", { ascending: false })
      .order("id"); // desempate estável: a lista não muda de ordem depois de uma ação
  let { data: recs } = await selecionarRecs();
  // Dados do YouTube com mais de 30 dias: atualiza ou apaga antes de mostrar
  const vencidas = (recs ?? []).map((r) => r.aulas as unknown as Aula).filter((a) => a.titulo && dadosVencidos(a.verificado_em));
  if (vencidas.length && (await atualizarAulasVencidas(criarClienteAdmin(), vencidas))) ({ data: recs } = await selecionarRecs());

  const [{ data: mapas }, { data: audios }] = await Promise.all([
    supabase.from("mapas_mentais").select("id, titulo, conteudo, baseado_em_erros, created_at").eq("assunto_id", assuntoId).order("created_at", { ascending: false }).limit(10),
    supabase.from("audios").select("id, roteiro, status, erro, storage_path, duracao_segundos, created_at").eq("assunto_id", assuntoId).order("created_at", { ascending: false }).limit(5),
  ]);
  const audioPronto = (audios ?? []).find((a) => a.status === "pronto" && a.storage_path);
  const { data: assinado } = audioPronto ? await supabase.storage.from("audios").createSignedUrl(audioPronto.storage_path!, 3600) : { data: null };
  const ultimoAudio = (audios ?? [])[0];
  const roteiro = ultimoAudio ? validarRoteiro(ultimoAudio.roteiro) : null;

  const temIA = obterProvedorIA() !== null;
  const temVoz = obterProvedorVoz() !== null;
  const temYoutube = obterProvedorYoutube() !== null;
  const { historico: h, classificacao: cl } = ctx;
  const ativas = (recs ?? []).filter((r) => r.status !== "descartada");
  const descartadas = (recs ?? []).length - ativas.length;
  const mapaAtual = mapas?.[0] ? validarMapaMental(mapas[0].conteudo) : null;

  return (
    <section className="flex flex-col gap-5">
      <div>
        <Link href={`/concursos/${id}/reforco`} className="text-sm text-indigo-700 underline">← Reforço</Link>
        <p className="mt-2 text-xs font-medium uppercase tracking-wide text-slate-500">{ctx.disciplina.nome}</p>
        <h1 className="text-2xl font-semibold text-slate-900 break-words">{ctx.assunto.nome}</h1>
        <p className="mt-1 text-slate-700">
          {h.respondidas
            ? `Você acertou ${h.acertos} de ${h.respondidas} questões (${cl.percentual}%). ${cl.reforco ? ROTULO_REFORCO[cl.reforco] + "." : ""}`
            : "Você ainda não respondeu questões deste assunto."}
          {h.respondidas > 0 && cl.confiancaBaixa ? " Ainda são poucas respostas: a classificação pode mudar." : ""}
        </p>
      </div>

      {/* Aulas do YouTube */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold text-slate-900">Aulas gratuitas no YouTube</h2>
        <p className="mb-3 text-sm text-slate-600">Aulas públicas e gratuitas sobre este assunto exato. Os dados vêm do YouTube e são conferidos de novo a cada 30 dias.</p>
        {!temYoutube && <Aviso tipo="info">{MENSAGEM_SEM_YOUTUBE}</Aviso>}
        <ul className="flex flex-col gap-4">
          {ativas.map((r) => {
            const a = r.aulas as unknown as Aula;
            const semDados = !a.titulo;
            return (
              <li key={r.id} className="flex flex-col gap-2 rounded-xl border border-slate-200 p-4">
                <p className="text-xs font-medium text-red-700">Fonte: YouTube</p>
                {semDados ? (
                  <p className="text-sm text-slate-700">
                    Aula do YouTube (os dados passaram de 30 dias e serão conferidos de novo; {a.disponivel ? "abra pelo link" : "o vídeo não está mais disponível"}).
                  </p>
                ) : (
                  <>
                    <a href={a.url} target="_blank" rel="noopener noreferrer" className="font-medium text-indigo-800 underline break-words">{a.titulo}</a>
                    <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm text-slate-700 sm:grid-cols-2">
                      <div><dt className="inline text-slate-500">Canal: </dt><dd className="inline">{a.canal_id ? <a className="underline" href={`https://www.youtube.com/channel/${a.canal_id}`} target="_blank" rel="noopener noreferrer">{a.canal_nome}</a> : a.canal_nome}</dd></div>
                      <div><dt className="inline text-slate-500">Professor: </dt><dd className="inline">não informado pelo YouTube (veja o canal)</dd></div>
                      <div><dt className="inline text-slate-500">Duração: </dt><dd className="inline">{formatarDuracao(a.duracao_segundos)}</dd></div>
                      <div><dt className="inline text-slate-500">Publicada em: </dt><dd className="inline">{dataBR(a.publicado_em)}</dd></div>
                      <div><dt className="inline text-slate-500">Nível: </dt><dd className="inline">{r.nivel ? NIVEL[r.nivel as keyof typeof NIVEL] : "não informado"}</dd></div>
                      <div><dt className="inline text-slate-500">Gratuidade: </dt><dd className="inline">vídeo público e gratuito no YouTube</dd></div>
                      <div><dt className="inline text-slate-500">Assunto: </dt><dd className="inline">{ctx.assunto.nome}</dd></div>
                      <div><dt className="inline text-slate-500">Verificada em: </dt><dd className="inline">{dataBR(a.verificado_em)}</dd></div>
                    </dl>
                  </>
                )}
                <p className="text-sm text-slate-700"><span className="text-slate-500">Por que recomendamos: </span>{r.motivo}</p>
                {r.status === "assistida" && (
                  <p className="text-sm text-emerald-800">
                    Assistida em {dataBR(r.assistida_em)}.{r.avaliacao_utilidade ? ` Sua avaliação: ${NOTA[r.avaliacao_utilidade as keyof typeof NOTA]}.` : ""}
                    {r.percentual_depois !== null ? ` Antes: ${Number(r.percentual_antes ?? 0)}% · Depois da aula: ${Number(r.percentual_depois)}%.` : ""}
                  </p>
                )}
                {r.atividade_aula_id && r.status !== "assistida" && <p className="text-xs text-slate-500">Está no seu plano de estudos.</p>}
                {!semDados && a.incorporavel && a.disponivel && <PlayerYoutube videoId={a.youtube_video_id} titulo={a.titulo!} />}
                <AcoesAula
                  recId={r.id}
                  status={r.status}
                  noPlano={!!r.atividade_aula_id}
                  nota={r.avaliacao_utilidade}
                  temBateria={!!r.atividade_questoes_id}
                  atividadeQuestoes={r.atividade_questoes_id}
                  concursoId={id}
                />
              </li>
            );
          })}
        </ul>
        {temYoutube && <div className="mt-3"><BotaoRecomendar assuntoId={assuntoId} mais={ativas.length > 0} /></div>}
        {descartadas > 0 && <p className="mt-2 text-xs text-slate-500">{descartadas} aula(s) descartada(s) por você não aparecem mais.</p>}
        <p className="mt-3 text-xs text-slate-500">
          As aulas são de terceiros. Ao assistir, valem os <a className="underline" href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer">Termos de Serviço do YouTube</a>.
        </p>
      </div>

      {/* Mapa mental */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-1 text-lg font-semibold text-slate-900">Mapa mental</h2>
        <p className="mb-3 text-sm text-slate-600">Feito a partir dos seus erros neste assunto{ctx.erros.length ? ` (${ctx.erros.length} erro(s) recente(s))` : ""}.</p>
        {mapaAtual && <VerMapa mapa={mapaAtual} />}
        {(mapas?.length ?? 0) > 1 && (
          <details className="mt-3">
            <summary className="cursor-pointer text-sm font-medium text-indigo-700">Mapas anteriores ({mapas!.length - 1})</summary>
            <div className="mt-3 flex flex-col gap-6">
              {mapas!.slice(1).map((m) => {
                const v = validarMapaMental(m.conteudo);
                return v ? <div key={m.id}><p className="mb-1 text-xs text-slate-500">Gerado em {dataBR(m.created_at)} · {m.baseado_em_erros} erro(s)</p><VerMapa mapa={v} /></div> : null;
              })}
            </div>
          </details>
        )}
        <div className="mt-3">{temIA ? <BotaoMapa assuntoId={assuntoId} existe={!!mapaAtual} /> : <Aviso tipo="info">{MENSAGEM_SEM_IA}</Aviso>}</div>
      </div>

      {/* Áudio */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-1 text-lg font-semibold text-slate-900">Áudio: professor e aluno</h2>
        <p className="mb-3 text-sm text-slate-600">Uma conversa de cerca de 3 minutos com duas vozes, sobre as suas dúvidas neste assunto. Só é gerado quando você pede.</p>
        {audioPronto && assinado?.signedUrl && (
          <div className="flex flex-col gap-1">
            <audio controls preload="none" src={assinado.signedUrl} className="w-full" aria-label="Áudio de reforço: professor e aluno" />
            <p className="text-xs text-slate-500">Voz gerada por IA{audioPronto.duracao_segundos ? ` · ${formatarDuracao(audioPronto.duracao_segundos)}` : ""}. Pode conter erro.</p>
          </div>
        )}
        {ultimoAudio?.status === "falhou" && <Aviso tipo="erro">O último áudio não foi gerado: {ultimoAudio.erro}</Aviso>}
        {roteiro && (
          <details className="mt-2">
            <summary className="cursor-pointer text-sm font-medium text-indigo-700">Ler a conversa ({roteiro.titulo})</summary>
            <ol className="mt-2 flex flex-col gap-1 text-sm">
              {roteiro.falas.map((f, i) => (
                <li key={i}><strong className={f.quem === "professor" ? "text-indigo-800" : "text-emerald-800"}>{f.quem === "professor" ? "Professor" : "Aluno"}:</strong> {f.texto}</li>
              ))}
            </ol>
          </details>
        )}
        <div className="mt-3">
          {temVoz ? <BotaoAudio assuntoId={assuntoId} existe={!!audioPronto} /> : <Aviso tipo="info">{MENSAGEM_SEM_IA} Sem ela, o áudio com duas vozes não é gerado.</Aviso>}
        </div>
      </div>
    </section>
  );
}
