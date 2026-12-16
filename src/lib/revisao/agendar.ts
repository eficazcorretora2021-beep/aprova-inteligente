import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hojeBrasil, formatarData } from "@/lib/datas";
import { TAMANHO_REVISAO } from "@/lib/questoes/bateria";
import { DESCRICAO_MOTIVO, INTERVALOS_REVISAO, dataDaRevisao, proximaRevisao, type EstadoRevisao } from "./espacada";

/**
 * Ajusta a próxima revisão do assunto no plano ativo, conforme o resultado:
 * move a revisão pendente mais próxima (ou cria uma) e registra em `revisoes`.
 * Usa o cliente do usuário (RLS); o banco recusa datas que violem a regra da prova.
 */
export async function reagendarRevisao(
  supabase: SupabaseClient,
  p: { assuntoId: string; planoId: string; planoAtivo: boolean; dataProva: string | null; percentual: number | null; tipoAtividade: string; dominioConsistente: boolean },
): Promise<string | null> {
  if (!p.planoAtivo || p.percentual === null) return null;
  const hoje = hojeBrasil();
  const { data: pendentes } = await supabase
    .from("atividades")
    .select("id, data")
    .eq("plano_id", p.planoId)
    .eq("assunto_id", p.assuntoId)
    .eq("tipo", "revisao")
    .eq("status", "pendente")
    .gt("data", hoje)
    .order("data")
    .limit(1);
  const proxima = pendentes?.[0] ?? null;

  let estado: EstadoRevisao & { motivo: keyof typeof DESCRICAO_MOTIVO };
  if (p.tipoAtividade === "revisao") {
    const { data: agendada } = await supabase
      .from("revisoes")
      .select("id, numero_revisao, intervalo_dias")
      .eq("assunto_id", p.assuntoId)
      .eq("status", "agendada")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    let anterior: EstadoRevisao;
    if (agendada) {
      anterior = { numero: agendada.numero_revisao, intervalo: agendada.intervalo_dias };
      await supabase.from("revisoes").update({ status: "concluida", resultado_percentual: p.percentual }).eq("id", agendada.id);
    } else {
      const { count } = await supabase.from("atividades").select("id", { count: "exact", head: true }).eq("assunto_id", p.assuntoId).eq("tipo", "revisao").eq("status", "concluida");
      const n = Math.max(1, count ?? 1);
      anterior = { numero: n, intervalo: INTERVALOS_REVISAO[Math.min(n, INTERVALOS_REVISAO.length) - 1] };
    }
    estado = proximaRevisao(anterior, p.percentual, p.dominioConsistente);
  } else {
    // Depois de uma bateria de estudo: só antecipa quando o resultado foi fraco
    if (p.percentual >= 60 && proxima) return null;
    estado = proximaRevisao(null, p.percentual, false);
    if (p.percentual < 60) estado = { ...estado, motivo: "antecipada" };
  }

  const data = dataDaRevisao(hoje, estado.intervalo, p.dataProva);
  if (!data) return "A prova está muito perto: não há mais revisões com questões; use a revisão leve.";
  const objetivo = `Revisão ${estado.numero}: rever o resumo e os erros e fazer 5 questões rápidas. ${DESCRICAO_MOTIVO[estado.motivo]}`;
  let erro: { message: string } | null = null;
  const mantida = proxima?.data === data;
  if (proxima && !mantida) {
    ({ error: erro } = await supabase.from("atividades").update({ data, objetivo }).eq("id", proxima.id));
  } else if (!proxima) {
    ({ error: erro } = await supabase.from("atividades").insert({
      plano_id: p.planoId, data, ordem: 50, tipo: "revisao", assunto_id: p.assuntoId, objetivo, tempo_sugerido_min: 15, qtd_questoes: TAMANHO_REVISAO,
    }));
  }
  if (erro) return null;
  // Histórico das revisões: uma única revisão "agendada" por assunto, sempre com a data vigente
  const { data: aberta } = await supabase.from("revisoes").select("id").eq("assunto_id", p.assuntoId).eq("status", "agendada").limit(1).maybeSingle();
  const linha = { agendada_para: data, intervalo_dias: estado.intervalo, numero_revisao: estado.numero };
  if (aberta) await supabase.from("revisoes").update(linha).eq("id", aberta.id);
  else await supabase.from("revisoes").insert({ assunto_id: p.assuntoId, ...linha });
  if (mantida) return `Próxima revisão continua em ${formatarData(data)}.`;
  return `${DESCRICAO_MOTIVO[estado.motivo]} Próxima revisão: ${formatarData(data)}.`;
}
