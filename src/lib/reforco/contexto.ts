import "server-only";
import { criarClienteServidor } from "@/lib/supabase/server";
import { classificarDominio, estimativaDominio } from "@/lib/desempenho/dominio";
import { nivelDoDominio } from "@/lib/ia/prompts";
import { ROTULO_TIPO_ERRO, type TipoErro } from "@/lib/ia/prompts";
import type { ErroReal } from "@/lib/ia/prompts-reforco";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Assunto da pessoa logada (RLS) com disciplina, concurso, desempenho e erros reais. */
export async function carregarAssunto(assuntoId: string) {
  if (!UUID.test(assuntoId)) return null;
  const supabase = await criarClienteServidor();
  const { data: a } = await supabase
    .from("assuntos")
    .select("id, nome, chave, disciplinas!inner(nome, chave, concurso_id)")
    .eq("id", assuntoId)
    .maybeSingle();
  if (!a) return null;
  const disciplina = a.disciplinas as unknown as { nome: string; chave: string; concurso_id: string };
  const [{ data: d }, { data: erros }] = await Promise.all([
    supabase.from("desempenho_assuntos").select("total_respondidas, total_acertos, sessoes").eq("assunto_id", assuntoId).maybeSingle(),
    supabase
      .from("respostas")
      .select("id, resposta, tipo_erro, questoes(enunciado, gabarito)")
      .eq("assunto_id", assuntoId)
      .eq("correta", false)
      .order("respondida_em", { ascending: false })
      .limit(8),
  ]);
  const historico = d ? { respondidas: d.total_respondidas, acertos: d.total_acertos, sessoes: d.sessoes } : { respondidas: 0, acertos: 0, sessoes: 0 };
  const classificacao = classificarDominio(historico);
  const errosReais: (ErroReal & { id: string })[] = (erros ?? []).map((e) => {
    const q = e.questoes as unknown as { enunciado: string; gabarito: string };
    return {
      id: e.id,
      enunciado: q.enunciado,
      resposta: e.resposta,
      gabarito: q.gabarito,
      tipoErro: e.tipo_erro ? (ROTULO_TIPO_ERRO[e.tipo_erro as TipoErro] ?? null) : null,
    };
  });
  return {
    supabase,
    assunto: { id: a.id, nome: a.nome, chave: a.chave },
    disciplina,
    concursoId: disciplina.concurso_id,
    historico,
    classificacao,
    nivel: nivelDoDominio(estimativaDominio(d ? historico : null, null)),
    erros: errosReais,
  };
}
export type ContextoAssunto = NonNullable<Awaited<ReturnType<typeof carregarAssunto>>>;
