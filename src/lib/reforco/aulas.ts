import "server-only";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { obterProvedorYoutube } from "@/lib/youtube/config";
import { dadosVencidos, nivelDoTitulo } from "@/lib/youtube/recomendar";
import type { VideoYoutube } from "@/lib/youtube/tipos";

type Admin = ReturnType<typeof criarClienteAdmin>;

export const linhaAula = (v: VideoYoutube, termo: string | null, assuntoChave: string | null) => ({
  youtube_video_id: v.id,
  titulo: v.titulo,
  canal_nome: v.canalNome,
  canal_id: v.canalId,
  duracao_segundos: v.duracaoSegundos,
  publicado_em: v.publicadoEm,
  url: `https://www.youtube.com/watch?v=${v.id}`,
  gratuita: true,
  incorporavel: v.incorporavel,
  nivel_indicado: nivelDoTitulo(v.titulo),
  disponivel: v.publico,
  verificado_em: new Date().toISOString(),
  ...(termo ? { termo_busca: termo } : {}),
  ...(assuntoChave ? { assunto_chave: assuntoChave } : {}),
});

/**
 * Políticas do YouTube: dados da API guardados há mais de 30 dias são atualizados
 * (videos.list, 1 unidade) ou apagados. Sem chave, apaga título, canal, duração e data.
 */
export async function atualizarAulasVencidas(admin: Admin, aulas: { id: string; youtube_video_id: string; verificado_em: string | null }[]) {
  const vencidas = aulas.filter((a) => dadosVencidos(a.verificado_em));
  if (!vencidas.length) return 0;
  const yt = obterProvedorYoutube();
  let atuais: VideoYoutube[] | null = null;
  if (yt) {
    try {
      atuais = await yt.detalhes(vencidas.map((a) => a.youtube_video_id));
    } catch {
      atuais = null;
    }
  }
  const porId = new Map((atuais ?? []).map((v) => [v.id, v]));
  for (const a of vencidas) {
    const v = porId.get(a.youtube_video_id);
    if (v) await admin.from("aulas").update(linhaAula(v, null, null)).eq("id", a.id);
    else
      await admin
        .from("aulas")
        .update({
          titulo: null, canal_nome: null, canal_id: null, duracao_segundos: null, publicado_em: null, incorporavel: null,
          // Sem como confirmar (sem chave ou falha): a aula fica marcada para nova verificação.
          disponivel: atuais ? false : true,
          verificado_em: atuais ? new Date().toISOString() : a.verificado_em,
        })
        .eq("id", a.id);
  }
  return vencidas.length;
}
