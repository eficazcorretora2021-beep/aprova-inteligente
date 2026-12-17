"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/auth/sessao";
import { errosDoZod } from "@/lib/auth/validacao";
import { esquemaConcurso, lerFormularioConcurso } from "./validacao";
import { montarArvore } from "./arvore";
import { extrairTextoPdf, sha256Hex } from "@/lib/edital/pdf";
import { interpretarEdital, type Interpretacao } from "@/lib/edital/interpretar";
import { iaDisponivel, lerEditalComIA } from "@/lib/edital/ler-com-ia";

export type EstadoConcurso = {
  erros?: Record<string, string>;
  mensagem?: string;
  sucesso?: boolean;
  /** O que a pessoa digitou, para não perder nada quando há erro. */
  valores?: ReturnType<typeof lerFormularioConcurso>;
};

const uuid = z.uuid();

export async function salvarConcurso(
  concursoId: string | null,
  _: EstadoConcurso,
  form: FormData,
): Promise<EstadoConcurso> {
  await exigirUsuario();
  const valores = lerFormularioConcurso(form);
  const r = esquemaConcurso.safeParse(valores);
  if (!r.success) return { erros: errosDoZod(r.error), mensagem: "Corrija os campos destacados.", valores };

  const supabase = await criarClienteServidor();
  const dados = { ...r.data };

  if (!concursoId) {
    const { data, error } = await supabase
      .from("concursos")
      .insert({ ...dados, data_prova_origem: dados.data_prova ? "usuario" : null, data_prova_confirmada: Boolean(dados.data_prova) })
      .select("id")
      .single();
    if (error) return { mensagem: "Não foi possível salvar o concurso. Tente novamente.", valores };
    await supabase.from("registro_operacoes").insert({ acao: "concurso_criado", entidade: "concursos", entidade_id: data.id });
    redirect(`/concursos/${data.id}`);
  }

  if (!uuid.safeParse(concursoId).success) return { mensagem: "Concurso inválido." };
  const { data: atual } = await supabase.from("concursos").select("data_prova").eq("id", concursoId).maybeSingle();
  if (!atual) return { mensagem: "Concurso não encontrado." };

  const mudouData = atual.data_prova !== dados.data_prova;
  const { error } = await supabase
    .from("concursos")
    .update({
      ...dados,
      ...(mudouData
        ? { data_prova_origem: dados.data_prova ? "usuario" : null, data_prova_confirmada: Boolean(dados.data_prova), data_prova_trecho: null }
        : {}),
    })
    .eq("id", concursoId);
  if (error) return { mensagem: "Não foi possível salvar as alterações.", valores };
  if (mudouData) {
    await supabase.from("registro_operacoes").insert({
      acao: "data_prova_alterada",
      entidade: "concursos",
      entidade_id: concursoId,
      detalhes: { de: atual.data_prova, para: dados.data_prova },
    });
  }
  revalidatePath(`/concursos/${concursoId}`);
  redirect(`/concursos/${concursoId}`);
}

export type ResultadoEnvioEdital = { ok: boolean; mensagem: string; reaproveitado?: boolean };

/**
 * O navegador envia o PDF direto ao armazenamento privado (pasta do usuário)
 * e chama esta ação. O servidor baixa, confere o hash, extrai o texto uma
 * única vez e interpreta por regras (sem IA).
 */
export async function processarEdital(concursoId: string, sha: string, nomeArquivo: string): Promise<ResultadoEnvioEdital> {
  const usuario = await exigirUsuario();
  if (!uuid.safeParse(concursoId).success || !/^[0-9a-f]{64}$/.test(sha))
    return { ok: false, mensagem: "Envio inválido." };

  const supabase = await criarClienteServidor();
  const { data: concurso } = await supabase.from("concursos").select("id, cargo").eq("id", concursoId).maybeSingle();
  if (!concurso) return { ok: false, mensagem: "Concurso não encontrado." };

  const caminho = `${usuario.id}/${concursoId}/${sha}.pdf`;
  const nome = nomeArquivo.replace(/[^\p{L}\p{N} ._()-]/gu, "").slice(0, 150) || "edital.pdf";

  // Mesmo arquivo já processado para este concurso: reaproveita, sem reler.
  const { data: existente } = await supabase
    .from("editais")
    .select("id, status_extracao, estrutura_extraida")
    .eq("concurso_id", concursoId)
    .eq("sha256", sha)
    .maybeSingle();
  // Reaproveita só se a leitura anterior já foi com IA (ou se a IA não está configurada)
  const anterior = existente?.estrutura_extraida as Interpretacao | null;
  const lidaComIA = anterior?.metodo === "ia" && anterior.cargoPedido === concurso.cargo;
  if (existente?.status_extracao === "concluida" && (lidaComIA || !iaDisponivel())) {
    return { ok: true, reaproveitado: true, mensagem: "Este edital já tinha sido lido. Reaproveitamos a leitura anterior." };
  }

  const { data: arquivo, error: erroDownload } = await supabase.storage.from("editais").download(caminho);
  if (erroDownload || !arquivo) return { ok: false, mensagem: "Não encontramos o arquivo enviado. Tente enviar novamente." };
  const bytes = new Uint8Array(await arquivo.arrayBuffer());

  if ((await sha256Hex(bytes)) !== sha) {
    await supabase.storage.from("editais").remove([caminho]);
    return { ok: false, mensagem: "O arquivo chegou corrompido. Tente enviar novamente." };
  }

  const registro = {
    concurso_id: concursoId,
    storage_path: caminho,
    nome_arquivo: nome,
    sha256: sha,
    tamanho_bytes: bytes.byteLength,
    status_extracao: "processando" as const,
  };
  const { data: edital, error: erroEdital } = existente
    ? await supabase.from("editais").update(registro).eq("id", existente.id).select("id").single()
    : await supabase.from("editais").insert(registro).select("id").single();
  if (erroEdital || !edital) return { ok: false, mensagem: "Não foi possível registrar o edital." };

  const leitura = await extrairTextoPdf(bytes);
  if (leitura.status !== "concluida") {
    await supabase
      .from("editais")
      .update({ status_extracao: leitura.status, erro_extracao: leitura.erro, paginas: leitura.paginas ?? null })
      .eq("id", edital.id);
    if (leitura.status === "falhou") await supabase.storage.from("editais").remove([caminho]);
    return { ok: false, mensagem: leitura.erro };
  }

  let interpretacao: Interpretacao;
  try {
    interpretacao = interpretarEdital(leitura.texto);
    if (iaDisponivel())
      interpretacao = await lerEditalComIA({ userId: usuario.id, sha, textoBruto: leitura.texto, cargo: concurso.cargo, regras: interpretacao });
  } catch (e) {
    console.error("interpretarEdital falhou", e);
    await supabase
      .from("editais")
      .update({ status_extracao: "falhou", erro_extracao: "Falha na leitura automática do conteúdo.", paginas: leitura.paginas })
      .eq("id", edital.id);
    return {
      ok: false,
      mensagem: "O PDF foi recebido, mas não conseguimos ler o conteúdo automaticamente. Cadastre as disciplinas manualmente.",
    };
  }
  await supabase
    .from("editais")
    .update({
      status_extracao: "concluida",
      erro_extracao: null,
      paginas: leitura.paginas,
      texto_extraido: leitura.texto,
      estrutura_extraida: interpretacao,
    })
    .eq("id", edital.id);
  await supabase.from("registro_operacoes").insert({
    acao: "edital_lido",
    entidade: "editais",
    entidade_id: edital.id,
    detalhes: { paginas: leitura.paginas, disciplinas: interpretacao.disciplinas.length, metodo: interpretacao.metodo },
  });
  revalidatePath(`/concursos/${concursoId}`);
  return { ok: true, mensagem: "Edital lido. Agora confira as disciplinas, os assuntos e a data da prova." };
}

export type EstadoConteudo = { mensagem?: string; sucesso?: boolean };

export async function salvarConteudo(concursoId: string, _: EstadoConteudo, form: FormData): Promise<EstadoConteudo> {
  await exigirUsuario();
  if (!uuid.safeParse(concursoId).success) return { mensagem: "Concurso inválido." };

  let entrada: unknown;
  try {
    entrada = JSON.parse(String(form.get("arvore") ?? "[]"));
  } catch {
    return { mensagem: "Não foi possível ler as disciplinas enviadas." };
  }

  const supabase = await criarClienteServidor();
  const { data: edital } = await supabase
    .from("editais")
    .select("estrutura_extraida")
    .eq("concurso_id", concursoId)
    .eq("status_extracao", "concluida")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const lidas = ((edital?.estrutura_extraida as Interpretacao | null)?.disciplinas ?? []).map((d) => d.nome);

  const r = montarArvore(entrada, lidas);
  if (!r.ok) return { mensagem: r.erro };
  if (!r.arvore.length) return { mensagem: "Inclua pelo menos uma disciplina." };

  const { error } = await supabase.rpc("salvar_conteudo_programatico", { p_concurso: concursoId, p_arvore: r.arvore });
  if (error) return { mensagem: "Não foi possível salvar o conteúdo programático." };
  revalidatePath(`/concursos/${concursoId}`);
  return { sucesso: true, mensagem: "Conteúdo programático salvo." };
}

export type EstadoData = { mensagem?: string; sucesso?: boolean };

export async function confirmarDataProva(concursoId: string, _: EstadoData, form: FormData): Promise<EstadoData> {
  await exigirUsuario();
  if (!uuid.safeParse(concursoId).success) return { mensagem: "Concurso inválido." };
  const escolha = String(form.get("escolha") ?? "");
  const outra = String(form.get("outra_data") ?? "");
  const trecho = String(form.get("trecho") ?? "").slice(0, 500) || null;

  let data: string | null = null;
  let origem: "edital" | "usuario" | null = null;
  if (escolha === "indefinida") {
    data = null;
  } else if (escolha === "outra") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(outra)) return { mensagem: "Informe a data da prova." };
    data = outra;
    origem = "usuario";
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(escolha)) {
    data = escolha;
    origem = "edital";
  } else {
    return { mensagem: "Escolha uma opção." };
  }

  const supabase = await criarClienteServidor();
  const { data: atual } = await supabase.from("concursos").select("data_prova, data_inicio").eq("id", concursoId).maybeSingle();
  if (!atual) return { mensagem: "Concurso não encontrado." };
  if (data && data < atual.data_inicio) return { mensagem: "A data da prova não pode ser anterior ao início dos estudos." };

  const { error } = await supabase
    .from("concursos")
    .update({
      data_prova: data,
      data_prova_confirmada: data !== null,
      data_prova_origem: origem,
      data_prova_trecho: origem === "edital" ? trecho : null,
    })
    .eq("id", concursoId);
  if (error) return { mensagem: "Não foi possível salvar a data." };
  if (atual.data_prova !== data) {
    await supabase.from("registro_operacoes").insert({
      acao: "data_prova_alterada",
      entidade: "concursos",
      entidade_id: concursoId,
      detalhes: { de: atual.data_prova, para: data, origem },
    });
  }
  revalidatePath(`/concursos/${concursoId}`);
  return {
    sucesso: true,
    mensagem: data ? "Data da prova confirmada." : "Combinado: o planejamento será provisório até a data ser definida.",
  };
}
