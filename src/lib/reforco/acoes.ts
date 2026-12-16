"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { exigirUsuario } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { sha256Hex } from "@/lib/edital/pdf";
import { hojeBrasil } from "@/lib/datas";
import { executarIA, limiteIA, MENSAGEM_SEM_IA } from "@/lib/ia/executar";
import { obterProvedorVoz } from "@/lib/ia/config";
import { duracaoWav, VOZES } from "@/lib/ia/voz";
import { IaIndisponivel } from "@/lib/ia/tipos";
import { pedidoMapaMental, pedidoRoteiroAudio, validarMapaMental, validarRoteiro, type MapaMental, type Roteiro } from "@/lib/ia/prompts-reforco";
import { TAMANHO_BATERIA } from "@/lib/questoes/bateria";
import { LIMITE_YOUTUBE_DIA, MENSAGEM_SEM_YOUTUBE, obterProvedorYoutube } from "@/lib/youtube/config";
import { consultaYoutube, dadosVencidos, escolherAulas, motivoRecomendacao, VALIDADE_DADOS_DIAS } from "@/lib/youtube/recomendar";
import { YoutubeIndisponivel, type VideoYoutube } from "@/lib/youtube/tipos";
import { carregarAssunto, type ContextoAssunto } from "./contexto";
import { linhaAula } from "./aulas";

type Resultado = { ok: boolean; mensagem: string };
const uuid = z.uuid();
const enc = (s: string) => new TextEncoder().encode(s);
const caminho = (ctx: ContextoAssunto) => `/concursos/${ctx.concursoId}/reforco/${ctx.assunto.id}`;

// ---------------------------------------------------------------------------
// Aulas do YouTube
// ---------------------------------------------------------------------------

/** Pesquisa aulas gratuitas do assunto exato e recomenda até 3 (pesquisa reaproveitada por 30 dias). */
export async function recomendarAulas(assuntoId: string): Promise<Resultado> {
  const usuario = await exigirUsuario();
  const ctx = await carregarAssunto(assuntoId);
  if (!ctx) return { ok: false, mensagem: "Assunto não encontrado." };
  const yt = obterProvedorYoutube();
  if (!yt) return { ok: false, mensagem: MENSAGEM_SEM_YOUTUBE };
  const admin = criarClienteAdmin();
  const reforco = ctx.classificacao.reforco;
  const consulta = consultaYoutube(ctx.disciplina.nome, ctx.assunto.nome, reforco);
  const chave = await sha256Hex(enc(`yt|${yt.nome}|${consulta.toLowerCase()}`));
  const limite30 = new Date(Date.now() - VALIDADE_DADOS_DIAS * 86_400_000).toISOString();
  await admin.from("pesquisas_youtube").delete().lt("created_at", limite30);

  let ids: string[];
  const { data: cache } = await admin.from("pesquisas_youtube").select("video_ids").eq("chave", chave).maybeSingle();
  try {
    if (cache) {
      ids = cache.video_ids;
      await admin.from("uso_ia").insert({ user_id: usuario.id, operacao: "busca_youtube", provedor: yt.nome, reaproveitado_cache: true, custo_estimado_usd: 0 });
    } else {
      const desde = new Date(Date.now() - 86_400_000).toISOString();
      const { count } = await admin.from("uso_ia").select("id", { count: "exact", head: true }).eq("user_id", usuario.id).eq("operacao", "busca_youtube").eq("reaproveitado_cache", false).gte("created_at", desde);
      if ((count ?? 0) >= LIMITE_YOUTUBE_DIA) return { ok: false, mensagem: `Você atingiu o limite de ${LIMITE_YOUTUBE_DIA} pesquisas de aulas nas últimas 24 horas. Tente amanhã.` };
      const inicio = Date.now();
      ids = await yt.buscar(consulta);
      await admin.from("uso_ia").insert({ user_id: usuario.id, operacao: "busca_youtube", provedor: yt.nome, custo_estimado_usd: 0, duracao_ms: Date.now() - inicio });
      await admin.from("pesquisas_youtube").upsert({ chave, consulta, video_ids: ids, created_at: new Date().toISOString() });
    }
    if (!ids.length) return { ok: true, mensagem: "O YouTube não trouxe aulas para este assunto agora." };

    // Detalhes atuais (duração, se é público, se pode ser incorporado); reaproveita os verificados há menos de 30 dias
    const { data: conhecidas } = await admin.from("aulas").select("id, youtube_video_id, titulo, canal_id, canal_nome, duracao_segundos, publicado_em, incorporavel, disponivel, verificado_em").in("youtube_video_id", ids);
    const frescas = new Map((conhecidas ?? []).filter((a) => a.titulo && !dadosVencidos(a.verificado_em)).map((a) => [a.youtube_video_id, a]));
    const faltam = ids.filter((i) => !frescas.has(i));
    const novos = faltam.length ? await yt.detalhes(faltam) : [];
    if (novos.length) await admin.from("aulas").upsert(novos.map((v) => linhaAula(v, consulta, ctx.assunto.chave)), { onConflict: "youtube_video_id" });
    const videos: VideoYoutube[] = [
      ...novos,
      ...[...frescas.values()].map((a) => ({
        id: a.youtube_video_id, titulo: a.titulo!, canalId: a.canal_id ?? "", canalNome: a.canal_nome ?? "", publicadoEm: a.publicado_em,
        duracaoSegundos: a.duracao_segundos, incorporavel: a.incorporavel === true, publico: a.disponivel, aoVivo: false,
      })),
    ];

    const { data: jaRec } = await ctx.supabase.from("aulas_recomendadas").select("aulas(youtube_video_id)").eq("assunto_id", ctx.assunto.id);
    const excluir = new Set((jaRec ?? []).map((r) => (r.aulas as unknown as { youtube_video_id: string }).youtube_video_id));
    const escolhidas = escolherAulas(videos, ctx.assunto.nome, reforco, excluir);
    if (!escolhidas.length) return { ok: true, mensagem: "Não encontramos aulas novas e específicas deste assunto. Tente de novo outro dia." };
    const { data: aulas } = await admin.from("aulas").select("id, youtube_video_id, nivel_indicado").in("youtube_video_id", escolhidas.map((e) => e.id));
    const pct = ctx.historico.respondidas ? Math.round((ctx.historico.acertos / ctx.historico.respondidas) * 10000) / 100 : null;
    const motivo = motivoRecomendacao(ctx.historico, ctx.assunto.nome, reforco);
    const { error } = await ctx.supabase.from("aulas_recomendadas").insert(
      (aulas ?? []).map((a) => ({
        assunto_id: ctx.assunto.id, aula_id: a.id, motivo, nivel: a.nivel_indicado, percentual_antes: pct, verificada_em: new Date().toISOString(),
      })),
    );
    if (error) return { ok: false, mensagem: "Não foi possível salvar as recomendações." };
    revalidatePath(caminho(ctx));
    return { ok: true, mensagem: `${aulas?.length ?? 0} aula(s) recomendada(s).` };
  } catch (e) {
    const msg = e instanceof YoutubeIndisponivel ? e.message : "Falha ao pesquisar no YouTube.";
    await admin.from("uso_ia").insert({ user_id: usuario.id, operacao: "busca_youtube", provedor: yt.nome, erro: msg.slice(0, 300) });
    return { ok: false, mensagem: `${msg} O restante do sistema continua funcionando.` };
  }
}

async function carregarRecomendacao(recId: string) {
  if (!uuid.safeParse(recId).success) return null;
  const supabase = await criarClienteServidor();
  const { data } = await supabase
    .from("aulas_recomendadas")
    .select("id, status, assunto_id, atividade_aula_id, atividade_questoes_id, aulas(id, titulo, duracao_segundos)")
    .eq("id", recId)
    .maybeSingle();
  if (!data) return null;
  const ctx = await carregarAssunto(data.assunto_id);
  return ctx ? { supabase, rec: data, ctx, aula: data.aulas as unknown as { id: string; titulo: string | null; duracao_segundos: number | null } } : null;
}

async function planoAtivo(ctx: ContextoAssunto) {
  const { data } = await ctx.supabase.from("planos").select("id").eq("concurso_id", ctx.concursoId).eq("ativo", true).maybeSingle();
  return data?.id ?? null;
}
const msgBanco = (m?: string) =>
  m?.includes("dois dias") ? "Faltam 2 dias ou menos para a prova: agora é hora de revisão leve, não de novas atividades." : "Não foi possível incluir no plano.";

/** Coloca a aula no plano de hoje como atividade de reforço, com o tempo reservado. */
export async function agendarAula(recId: string): Promise<Resultado> {
  await exigirUsuario();
  const r = await carregarRecomendacao(recId);
  if (!r) return { ok: false, mensagem: "Recomendação não encontrada." };
  if (r.rec.atividade_aula_id) return { ok: true, mensagem: "A aula já está no plano." };
  const plano = await planoAtivo(r.ctx);
  if (!plano) return { ok: false, mensagem: "Gere o plano de estudos antes de incluir a aula." };
  const minutos = r.aula.duracao_segundos ? Math.min(180, Math.ceil(r.aula.duracao_segundos / 60) + 5) : 30;
  const { data: at, error } = await r.supabase
    .from("atividades")
    .insert({
      plano_id: plano, data: hojeBrasil(), ordem: 97, tipo: "reforco_aula", assunto_id: r.ctx.assunto.id, aula_id: r.aula.id, qtd_questoes: 0,
      tempo_sugerido_min: minutos, objetivo: `Assistir à aula de reforço "${(r.aula.titulo ?? "do YouTube").slice(0, 120)}" e depois fazer 10 questões.`,
    })
    .select("id")
    .single();
  if (error || !at) return { ok: false, mensagem: msgBanco(error?.message) };
  await r.supabase.from("aulas_recomendadas").update({ status: r.rec.status === "assistida" ? "assistida" : "agendada", atividade_aula_id: at.id }).eq("id", recId);
  revalidatePath(caminho(r.ctx));
  revalidatePath(`/concursos/${r.ctx.concursoId}/plano`);
  return { ok: true, mensagem: `Aula incluída no plano de hoje (${minutos} min reservados).` };
}

/** Só a própria pessoa marca como assistida (abrir o link não conta). */
export async function marcarAulaAssistida(recId: string, utilidade: number | null): Promise<Resultado> {
  await exigirUsuario();
  const r = await carregarRecomendacao(recId);
  if (!r) return { ok: false, mensagem: "Recomendação não encontrada." };
  const nota = utilidade === null ? null : z.number().int().min(1).max(5).safeParse(utilidade).success ? utilidade : null;
  const { error } = await r.supabase
    .from("aulas_recomendadas")
    .update({ status: "assistida", assistida_em: new Date().toISOString(), ...(nota ? { avaliacao_utilidade: nota } : {}) })
    .eq("id", recId);
  if (error) return { ok: false, mensagem: "Não foi possível registrar." };
  if (r.rec.atividade_aula_id) await r.supabase.from("atividades").update({ status: "concluida", concluida_em: new Date().toISOString() }).eq("id", r.rec.atividade_aula_id);
  revalidatePath(caminho(r.ctx));
  revalidatePath(`/concursos/${r.ctx.concursoId}/plano`);
  return { ok: true, mensagem: "Aula marcada como assistida." };
}

export async function avaliarAula(recId: string, utilidade: number): Promise<Resultado> {
  await exigirUsuario();
  if (!z.number().int().min(1).max(5).safeParse(utilidade).success) return { ok: false, mensagem: "Nota inválida." };
  const r = await carregarRecomendacao(recId);
  if (!r) return { ok: false, mensagem: "Recomendação não encontrada." };
  await r.supabase.from("aulas_recomendadas").update({ avaliacao_utilidade: utilidade }).eq("id", recId);
  revalidatePath(caminho(r.ctx));
  return { ok: true, mensagem: "Obrigado pela avaliação." };
}

export async function descartarAula(recId: string): Promise<Resultado> {
  await exigirUsuario();
  const r = await carregarRecomendacao(recId);
  if (!r) return { ok: false, mensagem: "Recomendação não encontrada." };
  await r.supabase.from("aulas_recomendadas").update({ status: "descartada" }).eq("id", recId);
  revalidatePath(caminho(r.ctx));
  return { ok: true, mensagem: "Aula descartada; ela não será recomendada de novo." };
}

/** Depois da aula: nova bateria de 10 questões do assunto, para comparar antes e depois. */
export async function questoesDepoisDaAula(recId: string): Promise<Resultado & { atividadeId?: string; concursoId?: string }> {
  await exigirUsuario();
  const r = await carregarRecomendacao(recId);
  if (!r) return { ok: false, mensagem: "Recomendação não encontrada." };
  if (r.rec.status !== "assistida") return { ok: false, mensagem: "Marque a aula como assistida antes." };
  if (r.rec.atividade_questoes_id) return { ok: true, mensagem: "Bateria já criada.", atividadeId: r.rec.atividade_questoes_id, concursoId: r.ctx.concursoId };
  const plano = await planoAtivo(r.ctx);
  if (!plano) return { ok: false, mensagem: "Gere o plano de estudos antes." };
  const { data: at, error } = await r.supabase
    .from("atividades")
    .insert({
      plano_id: plano, data: hojeBrasil(), ordem: 98, tipo: "recuperacao", assunto_id: r.ctx.assunto.id, qtd_questoes: TAMANHO_BATERIA, tempo_sugerido_min: 45,
      origem_atividade_id: r.rec.atividade_aula_id, objetivo: "Depois da aula: 10 questões para comparar o desempenho antes e depois.",
    })
    .select("id")
    .single();
  if (error || !at) return { ok: false, mensagem: msgBanco(error?.message) };
  await r.supabase.from("aulas_recomendadas").update({ atividade_questoes_id: at.id }).eq("id", recId);
  revalidatePath(`/concursos/${r.ctx.concursoId}/plano`);
  return { ok: true, mensagem: "Bateria criada.", atividadeId: at.id, concursoId: r.ctx.concursoId };
}

// ---------------------------------------------------------------------------
// Mapa mental
// ---------------------------------------------------------------------------

/** Mapa mental do assunto a partir dos erros reais. Sem erros novos, reaproveita o último. */
export async function gerarMapaMental(assuntoId: string): Promise<Resultado> {
  const usuario = await exigirUsuario();
  const ctx = await carregarAssunto(assuntoId);
  if (!ctx) return { ok: false, mensagem: "Assunto não encontrado." };
  const hash = await sha256Hex(enc(JSON.stringify(["mapa", ctx.assunto.chave, ctx.nivel, ctx.erros.map((e) => e.id).sort()])));
  const { data: existente } = await ctx.supabase.from("mapas_mentais").select("id").eq("assunto_id", ctx.assunto.id).eq("content_hash", hash).maybeSingle();
  if (existente) return { ok: true, mensagem: "Você não tem erros novos desde o último mapa; ele continua valendo." };
  const r = await executarIA<MapaMental>({
    userId: usuario.id,
    operacao: "mapa_mental",
    entrada: { d: ctx.disciplina.chave, a: ctx.assunto.chave, nivel: ctx.nivel, erros: ctx.erros.map((e) => `${e.enunciado.slice(0, 200)}|${e.resposta}|${e.gabarito}`) },
    pedido: pedidoMapaMental({ disciplina: ctx.disciplina.nome, assunto: ctx.assunto.nome, nivel: ctx.nivel, erros: ctx.erros }),
    validar: validarMapaMental,
    validadeDias: 180,
  });
  if (!r.ok) return { ok: false, mensagem: r.mensagem };
  const { error } = await ctx.supabase.from("mapas_mentais").insert({
    assunto_id: ctx.assunto.id, titulo: r.dados.titulo, conteudo: r.dados, content_hash: hash, modelo_ia: r.modelo, baseado_em_erros: ctx.erros.length,
  });
  if (error) return { ok: false, mensagem: "Não foi possível salvar o mapa." };
  revalidatePath(caminho(ctx));
  return { ok: true, mensagem: "Mapa mental pronto." };
}

// ---------------------------------------------------------------------------
// Áudio com duas vozes
// ---------------------------------------------------------------------------

/** Gera, só quando pedido, o áudio professor e aluno. Áudio igual já gerado é reaproveitado. */
export async function gerarAudio(assuntoId: string): Promise<Resultado> {
  const usuario = await exigirUsuario();
  const ctx = await carregarAssunto(assuntoId);
  if (!ctx) return { ok: false, mensagem: "Assunto não encontrado." };
  const voz = obterProvedorVoz();
  if (!voz) return { ok: false, mensagem: `${MENSAGEM_SEM_IA} Sem ela, o áudio com duas vozes não pode ser gerado.` };
  const admin = criarClienteAdmin();

  const roteiro = await executarIA<Roteiro>({
    userId: usuario.id,
    operacao: "roteiro_audio",
    entrada: { d: ctx.disciplina.chave, a: ctx.assunto.chave, nivel: ctx.nivel, erros: ctx.erros.map((e) => `${e.enunciado.slice(0, 200)}|${e.resposta}|${e.gabarito}`) },
    pedido: pedidoRoteiroAudio({ disciplina: ctx.disciplina.nome, assunto: ctx.assunto.nome, nivel: ctx.nivel, erros: ctx.erros }),
    validar: validarRoteiro,
    validadeDias: 180,
  });
  if (!roteiro.ok) return { ok: false, mensagem: roteiro.mensagem };
  const hash = await sha256Hex(enc(JSON.stringify([voz.modelo, VOZES, roteiro.dados])));
  const { data: existente } = await ctx.supabase.from("audios").select("id, status").eq("assunto_id", ctx.assunto.id).eq("content_hash", hash).maybeSingle();
  if (existente?.status === "pronto") return { ok: true, mensagem: "Este áudio já existe; é o mesmo conteúdo." };
  const lim = await limiteIA(admin, usuario.id);
  if (lim) return { ok: false, mensagem: lim };

  let id = existente?.id;
  if (!id) {
    const { data: novo, error } = await ctx.supabase
      .from("audios")
      .insert({ assunto_id: ctx.assunto.id, roteiro: roteiro.dados, content_hash: hash, status: "gerando", provedor: voz.nome, modelo_voz: voz.modelo, modelo_ia: roteiro.modelo })
      .select("id")
      .single();
    if (error || !novo) return { ok: false, mensagem: "Não foi possível iniciar o áudio." };
    id = novo.id;
  } else await ctx.supabase.from("audios").update({ status: "gerando", erro: null }).eq("id", id);

  const inicio = Date.now();
  try {
    const a = await voz.gerarDialogo(roteiro.dados.falas);
    await admin.from("uso_ia").insert({
      user_id: usuario.id, operacao: "audio_tts", provedor: voz.nome, modelo: voz.modelo, tokens_entrada: a.tokensEntrada, tokens_saida: a.tokensSaida,
      custo_estimado_usd: 0, duracao_ms: Date.now() - inicio,
    });
    const path = `${usuario.id}/${id}.wav`;
    const up = await admin.storage.from("audios").upload(path, a.audio, { contentType: "audio/wav", upsert: true });
    if (up.error) throw new IaIndisponivel("Não foi possível guardar o áudio.", true);
    await ctx.supabase.from("audios").update({ status: "pronto", storage_path: path, duracao_segundos: duracaoWav(a.audio), tamanho_bytes: a.audio.byteLength, erro: null }).eq("id", id);
    revalidatePath(caminho(ctx));
    return { ok: true, mensagem: "Áudio pronto." };
  } catch (e) {
    const msg = e instanceof IaIndisponivel ? e.message : "Falha inesperada ao gerar o áudio.";
    await admin.from("uso_ia").insert({ user_id: usuario.id, operacao: "audio_tts", provedor: voz.nome, modelo: voz.modelo, erro: msg.slice(0, 300), duracao_ms: Date.now() - inicio });
    await ctx.supabase.from("audios").update({ status: "falhou", erro: msg.slice(0, 300) }).eq("id", id);
    revalidatePath(caminho(ctx));
    return { ok: false, mensagem: `${msg} O roteiro ficou salvo para leitura; tente gerar o áudio mais tarde.` };
  }
}
