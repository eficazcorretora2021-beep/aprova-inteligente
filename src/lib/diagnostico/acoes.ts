"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/auth/sessao";
import { recalcularDesempenho } from "@/lib/desempenho/recalcular";
import { ROTULO_AUTOAVALIACAO, type Autoavaliacao } from "@/lib/desempenho/dominio";
import { resultadoDiagnostico, selecionarQuestoesDiagnostico, type QuestaoDisponivel } from "./selecionar";

const uuid = z.uuid();
type Resultado = { ok: boolean; mensagem: string };
const NIVEIS = Object.keys(ROTULO_AUTOAVALIACAO) as Autoavaliacao[];

async function diagnosticoAberto(concursoId: string) {
  const supabase = await criarClienteServidor();
  const { data } = await supabase
    .from("diagnosticos")
    .select("id, autoavaliacao, questoes")
    .eq("concurso_id", concursoId)
    .is("concluido_em", null)
    .order("iniciado_em", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (data) return data;
  const { data: novo } = await supabase.from("diagnosticos").insert({ concurso_id: concursoId }).select("id, autoavaliacao, questoes").single();
  return novo;
}

export async function salvarAutoavaliacao(concursoId: string, _: Resultado | null, form: FormData): Promise<Resultado> {
  await exigirUsuario();
  if (!uuid.safeParse(concursoId).success) return { ok: false, mensagem: "Concurso inválido." };
  const supabase = await criarClienteServidor();
  const { data: disciplinas } = await supabase.from("disciplinas").select("id").eq("concurso_id", concursoId);
  if (!disciplinas?.length) return { ok: false, mensagem: "Cadastre as disciplinas do edital primeiro." };
  const auto: Record<string, Autoavaliacao> = {};
  for (const d of disciplinas) {
    const v = form.get(`nivel_${d.id}`);
    if (typeof v === "string" && NIVEIS.includes(v as Autoavaliacao)) auto[d.id] = v as Autoavaliacao;
  }
  if (!Object.keys(auto).length) return { ok: false, mensagem: "Escolha o seu nível em pelo menos uma disciplina." };
  const diag = await diagnosticoAberto(concursoId);
  if (!diag) return { ok: false, mensagem: "Não foi possível salvar." };
  const { error } = await supabase.from("diagnosticos").update({ autoavaliacao: auto }).eq("id", diag.id);
  if (error) return { ok: false, mensagem: "Não foi possível salvar." };
  revalidatePath(`/concursos/${concursoId}/diagnostico`);
  return { ok: true, mensagem: "Autoavaliação salva." };
}

/** Questões do candidato que podem ser usadas no diagnóstico deste concurso. */
async function questoesDisponiveis(concursoId: string): Promise<QuestaoDisponivel[]> {
  const supabase = await criarClienteServidor();
  const [{ data: classif }, { data: analise }] = await Promise.all([
    supabase
      .from("questao_assuntos")
      .select("questao_id, disciplina_id, assunto_id, questoes!inner(gabarito, gabarito_status)")
      .eq("concurso_id", concursoId)
      .not("disciplina_id", "is", null),
    supabase.from("analises_incidencia").select("resultado").eq("concurso_id", concursoId).order("calculada_em", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const prioridade = new Map(
    ((analise?.resultado as { assuntos?: { assuntoId: string; pontuacao: number }[] } | null)?.assuntos ?? []).map((a) => [a.assuntoId, a.pontuacao]),
  );
  return (classif ?? []).map((c) => {
    const q = c.questoes as unknown as { gabarito: string | null; gabarito_status: string };
    return {
      id: c.questao_id,
      disciplinaId: c.disciplina_id!,
      assuntoId: c.assunto_id,
      gabarito: q.gabarito,
      gabaritoStatus: q.gabarito_status,
      prioridade: (c.assunto_id && prioridade.get(c.assunto_id)) || 0,
    };
  });
}

export async function iniciarQuestoesDiagnostico(concursoId: string): Promise<Resultado> {
  await exigirUsuario();
  if (!uuid.safeParse(concursoId).success) return { ok: false, mensagem: "Concurso inválido." };
  const supabase = await criarClienteServidor();
  const disponiveis = await questoesDisponiveis(concursoId);
  const { data: ja } = await supabase.from("respostas").select("questao_id").not("diagnostico_id", "is", null);
  const ids = selecionarQuestoesDiagnostico(disponiveis, new Set((ja ?? []).map((r) => r.questao_id)));
  if (!ids.length)
    return { ok: false, mensagem: "Ainda não há questões com gabarito para este concurso. Adicione provas anteriores com gabarito ou use só a autoavaliação." };
  const diag = await diagnosticoAberto(concursoId);
  if (!diag) return { ok: false, mensagem: "Não foi possível iniciar." };
  await supabase.from("diagnosticos").update({ questoes: ids }).eq("id", diag.id);
  revalidatePath(`/concursos/${concursoId}/diagnostico`);
  return { ok: true, mensagem: `${ids.length} questões separadas para o diagnóstico.` };
}

const esquemaResposta = z.object({
  diagnosticoId: uuid,
  questaoId: uuid,
  resposta: z.string().trim().toUpperCase().regex(/^([A-E]|C|E)$/, "Resposta inválida."),
  tempoSegundos: z.number().int().min(0).max(3600).nullable(),
  confianca: z.number().int().min(1).max(5).nullable(),
});

export async function responderDiagnostico(dados: z.input<typeof esquemaResposta>): Promise<Resultado> {
  await exigirUsuario();
  const r = esquemaResposta.safeParse(dados);
  if (!r.success) return { ok: false, mensagem: "Resposta inválida." };
  const { diagnosticoId, questaoId, resposta, tempoSegundos, confianca } = r.data;
  const supabase = await criarClienteServidor();
  const { data: diag } = await supabase.from("diagnosticos").select("id, concurso_id, questoes, concluido_em").eq("id", diagnosticoId).maybeSingle();
  if (!diag || diag.concluido_em) return { ok: false, mensagem: "Diagnóstico não encontrado ou já concluído." };
  if (!(diag.questoes as string[]).includes(questaoId)) return { ok: false, mensagem: "Esta questão não faz parte do diagnóstico." };
  const { count } = await supabase.from("respostas").select("id", { count: "exact", head: true }).eq("diagnostico_id", diagnosticoId).eq("questao_id", questaoId);
  if (count) return { ok: true, mensagem: "Resposta já registrada." };

  // A correção é feita no servidor, a partir do gabarito guardado
  const [{ data: q }, { data: qa }] = await Promise.all([
    supabase.from("questoes").select("gabarito").eq("id", questaoId).maybeSingle(),
    supabase.from("questao_assuntos").select("assunto_id").eq("questao_id", questaoId).eq("concurso_id", diag.concurso_id).maybeSingle(),
  ]);
  if (!q?.gabarito || q.gabarito === "ANULADA") return { ok: false, mensagem: "Questão sem gabarito válido." };
  const { error } = await supabase.from("respostas").insert({
    questao_id: questaoId,
    assunto_id: qa?.assunto_id ?? null,
    diagnostico_id: diagnosticoId,
    resposta,
    correta: resposta === q.gabarito,
    tempo_segundos: tempoSegundos,
    confianca,
  });
  if (error) return { ok: false, mensagem: "Não foi possível registrar a resposta." };
  revalidatePath(`/concursos/${diag.concurso_id}/diagnostico`);
  return { ok: true, mensagem: "Resposta registrada." };
}

export async function concluirDiagnostico(diagnosticoId: string): Promise<Resultado> {
  await exigirUsuario();
  if (!uuid.safeParse(diagnosticoId).success) return { ok: false, mensagem: "Diagnóstico inválido." };
  const supabase = await criarClienteServidor();
  const { data: diag } = await supabase.from("diagnosticos").select("id, concurso_id, autoavaliacao, concluido_em").eq("id", diagnosticoId).maybeSingle();
  if (!diag || diag.concluido_em) return { ok: false, mensagem: "Diagnóstico não encontrado ou já concluído." };
  const { data: respostas } = await supabase
    .from("respostas")
    .select("questao_id, assunto_id, correta, tempo_segundos")
    .eq("diagnostico_id", diagnosticoId);
  if (!respostas?.length && !Object.keys(diag.autoavaliacao ?? {}).length)
    return { ok: false, mensagem: "Responda à autoavaliação ou a pelo menos uma questão antes de concluir." };
  const { data: classif } = await supabase
    .from("questao_assuntos")
    .select("questao_id, disciplina_id")
    .eq("concurso_id", diag.concurso_id)
    .in("questao_id", (respostas ?? []).map((r) => r.questao_id));
  const disciplinaDe = new Map((classif ?? []).map((c) => [c.questao_id, c.disciplina_id]));
  const resultado = resultadoDiagnostico(
    (respostas ?? []).map((r) => ({ disciplinaId: disciplinaDe.get(r.questao_id) ?? "", assuntoId: r.assunto_id, correta: r.correta, tempoSegundos: r.tempo_segundos })),
  );
  const { error } = await supabase.from("diagnosticos").update({ resultado, concluido_em: new Date().toISOString() }).eq("id", diagnosticoId);
  if (error) return { ok: false, mensagem: "Não foi possível concluir." };
  await recalcularDesempenho(supabase, (respostas ?? []).map((r) => r.assunto_id).filter((x): x is string => Boolean(x)));
  revalidatePath(`/concursos/${diag.concurso_id}/diagnostico`);
  return { ok: true, mensagem: "Diagnóstico concluído. Agora gere o seu plano de estudos." };
}
