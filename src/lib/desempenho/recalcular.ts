import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { classificarDominio, percentual } from "./dominio";

/**
 * Recalcula os indicadores de desempenho dos assuntos a partir de TODAS as respostas
 * (fonte única de dados). Usa o cliente do usuário, com RLS.
 */
export async function recalcularDesempenho(supabase: SupabaseClient, assuntoIds: string[]) {
  const ids = [...new Set(assuntoIds)].filter(Boolean);
  if (!ids.length) return;
  const { data: respostas } = await supabase
    .from("respostas")
    .select("assunto_id, correta, tempo_segundos, diagnostico_id, atividade_id, simulado_id, respondida_em")
    .in("assunto_id", ids)
    .order("respondida_em", { ascending: true });
  for (const id of ids) {
    const lista = (respostas ?? []).filter((r) => r.assunto_id === id);
    const acertos = lista.filter((r) => r.correta).length;
    // Sessão = diagnóstico, atividade ou simulado (ou o dia, quando avulsa)
    const sessoes = new Set(lista.map((r) => r.diagnostico_id ?? r.atividade_id ?? r.simulado_id ?? String(r.respondida_em).slice(0, 10))).size;
    const recentes = lista.slice(-10);
    const tempos = lista.map((r) => r.tempo_segundos).filter((t): t is number => t !== null);
    const c = classificarDominio({
      respondidas: lista.length,
      acertos,
      sessoes,
      percentualRecente: recentes.length >= 5 ? percentual(recentes.filter((r) => r.correta).length, recentes.length) : null,
    });
    await supabase.from("desempenho_assuntos").upsert(
      {
        assunto_id: id,
        total_respondidas: lista.length,
        total_acertos: acertos,
        sessoes,
        tempo_medio_segundos: tempos.length ? Math.round((tempos.reduce((a, b) => a + b, 0) / tempos.length) * 100) / 100 : null,
        status: c.status,
        confianca_baixa: c.confiancaBaixa,
        atualizado_em: new Date().toISOString(),
      },
      { onConflict: "assunto_id" },
    );
  }
}
