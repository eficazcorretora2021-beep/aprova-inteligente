import "server-only";
import { cookies } from "next/headers";
import type { criarClienteServidor } from "@/lib/supabase/server";
import { ROTULO_TIPO_SIMULADO } from "@/lib/simulados/regras";
import { COOKIE_ULTIMO_CONCURSO, proximoPasso, type Passo, type Situacao } from "./continuar";

type Cliente = Awaited<ReturnType<typeof criarClienteServidor>>;

export type ConcursoBasico = { id: string; nome: string; cargo: string | null; banca_nome: string | null; data_prova: string | null };
export type ResumoConcurso = ConcursoBasico & {
  passo: Passo;
  /** Atividades do plano ativo (descanso não conta); null quando ainda não há plano. */
  plano: { feitas: number; total: number } | null;
  hoje: { pendentes: number; minutos: number };
};

export async function ultimoConcursoAberto(): Promise<string | null> {
  return (await cookies()).get(COOKIE_ULTIMO_CONCURSO)?.value ?? null;
}

/** Situação de cada concurso da pessoa logada (a RLS garante que só vêm os dela). */
export function carregarResumos(supabase: Cliente, concursos: ConcursoBasico[], hoje: string): Promise<ResumoConcurso[]> {
  return Promise.all(concursos.map((c) => resumir(supabase, c, hoje)));
}

const ultimaResposta = (r: unknown) => (r as { respondida_em: string }[])[0]?.respondida_em;

async function resumir(supabase: Cliente, c: ConcursoBasico, hoje: string): Promise<ResumoConcurso> {
  const [disciplinas, editais, diagnosticos, simulados, { data: plano }] = await Promise.all([
    supabase.from("disciplinas").select("id", { count: "exact", head: true }).eq("concurso_id", c.id),
    supabase.from("editais").select("id", { count: "exact", head: true }).eq("concurso_id", c.id).eq("status_extracao", "concluida"),
    supabase.from("diagnosticos").select("id", { count: "exact", head: true }).eq("concurso_id", c.id).is("concluido_em", null),
    supabase
      .from("simulados")
      .select("id, tipo, iniciado_em, respostas(respondida_em)")
      .eq("concurso_id", c.id)
      .is("finalizado_em", null)
      .order("respondida_em", { referencedTable: "respostas", ascending: false })
      .limit(1, { referencedTable: "respostas" }),
    supabase.from("planos").select("id").eq("concurso_id", c.id).eq("ativo", true).maybeSingle(),
  ]);

  const emAndamento: Situacao["emAndamento"] = (simulados.data ?? []).map((s) => ({
    tipo: "simulado",
    id: s.id,
    nome: ROTULO_TIPO_SIMULADO[s.tipo] ?? s.tipo,
    em: ultimaResposta(s.respostas) ?? s.iniciado_em,
  }));
  let andamentoPlano: ResumoConcurso["plano"] = null;
  let pendentesHoje: { tempo_sugerido_min: number | null }[] = [];

  if (plano) {
    const contar = () => supabase.from("atividades").select("id", { count: "exact", head: true }).eq("plano_id", plano.id).neq("tipo", "descanso");
    const [total, feitas, deHoje, baterias] = await Promise.all([
      contar(),
      contar().eq("status", "concluida"),
      supabase.from("atividades").select("tempo_sugerido_min").eq("plano_id", plano.id).eq("data", hoje).neq("tipo", "descanso").eq("status", "pendente"),
      supabase
        .from("atividades")
        .select("id, assuntos(nome), respostas!inner(respondida_em)")
        .eq("plano_id", plano.id)
        .in("status", ["pendente", "adiada"])
        .order("respondida_em", { referencedTable: "respostas", ascending: false })
        .limit(1, { referencedTable: "respostas" }),
    ]);
    andamentoPlano = { feitas: feitas.count ?? 0, total: total.count ?? 0 };
    pendentesHoje = deHoje.data ?? [];
    for (const b of baterias.data ?? []) {
      const em = ultimaResposta(b.respostas);
      if (em) emAndamento.push({ tipo: "bateria", id: b.id, nome: (b.assuntos as unknown as { nome: string } | null)?.nome ?? "atividade do plano", em });
    }
  }

  return {
    ...c,
    passo: proximoPasso({
      concursoId: c.id,
      temEditalLido: (editais.count ?? 0) > 0,
      temDisciplinas: (disciplinas.count ?? 0) > 0,
      temPlano: Boolean(plano),
      diagnosticoAberto: (diagnosticos.count ?? 0) > 0,
      emAndamento,
    }),
    plano: andamentoPlano,
    hoje: { pendentes: pendentesHoje.length, minutos: pendentesHoje.reduce((t, a) => t + (a.tempo_sugerido_min ?? 0), 0) },
  };
}
