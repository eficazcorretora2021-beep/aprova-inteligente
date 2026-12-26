"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { criarClienteServidor } from "@/lib/supabase/server";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { exigirUsuario } from "@/lib/auth/sessao";
import { errosDoZod } from "@/lib/auth/validacao";
import { chave } from "@/lib/edital/texto";
import { extrairTextoPdf, sha256Hex } from "@/lib/edital/pdf";
import { hojeBrasil } from "@/lib/datas";
import { baixarPdfPublico } from "@/lib/busca/baixar-pdf";
import { extrairQuestoes } from "./extrair-questoes";
import { combinarGabarito, escolherGabarito, lerGabaritos, type Gabarito } from "./gabarito";
import { classificarQuestao } from "./classificar";
import { calcularRelevancia, selecionarProvas } from "./relevancia";
import { bancaChave } from "./banca-chave";
import { calcularIncidencia } from "@/lib/analise/incidencia";

const uuid = z.uuid();
type Resultado = { ok: boolean; mensagem: string };

async function concursoDoUsuario(concursoId: string) {
  if (!uuid.safeParse(concursoId).success) return null;
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("concursos").select("id, cargo, orgao, banca_nome, estado, data_prova").eq("id", concursoId).maybeSingle();
  return data;
}

async function provaDoUsuario(cpId: string) {
  if (!uuid.safeParse(cpId).success) return null;
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("concurso_provas").select("id, concurso_id, ano, link").eq("id", cpId).maybeSingle();
  return data;
}

// ---------------------------------------------------------------------------
// Cadastro manual / confirmação de candidata
// ---------------------------------------------------------------------------
const esquemaProva = z.object({
  nome: z.string().trim().min(3, "Informe o nome da prova.").max(200),
  ano: z
    .string()
    .trim()
    .transform((v) => (v ? Number(v) : null))
    .refine((v) => v === null || (Number.isInteger(v) && v >= 1950 && v <= 2100), "Ano inválido."),
  banca_nome: z.string().trim().max(120).transform((v) => v || null),
  orgao: z.string().trim().max(200).transform((v) => v || null),
  cargo: z.string().trim().max(200).transform((v) => v || null),
  link: z
    .string()
    .trim()
    .transform((v) => v || null)
    .refine((v) => v === null || /^https?:\/\/\S+$/i.test(v), "O link precisa começar com http:// ou https://."),
  mesmo_cargo: z.preprocess((v) => v === "on", z.boolean()),
  mesmo_orgao: z.preprocess((v) => v === "on", z.boolean()),
  mesma_area: z.preprocess((v) => v === "on", z.boolean()),
});

export type EstadoProva = { erros?: Record<string, string>; mensagem?: string; cpId?: string };

export async function salvarProva(concursoId: string, cpId: string | null, form: FormData): Promise<EstadoProva> {
  await exigirUsuario();
  const concurso = await concursoDoUsuario(concursoId);
  if (!concurso) return { mensagem: "Concurso não encontrado." };
  const bruto = Object.fromEntries([...form.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));
  const r = esquemaProva.safeParse({ mesmo_cargo: "", mesmo_orgao: "", mesma_area: "", ...bruto });
  if (!r.success) return { erros: errosDoZod(r.error), mensagem: "Corrija os campos destacados." };

  const relevancia = calcularRelevancia(
    { id: "x", mesmoCargo: r.data.mesmo_cargo, mesmoOrgao: r.data.mesmo_orgao, mesmaArea: r.data.mesma_area, bancaChave: bancaChave(r.data.banca_nome), ano: r.data.ano },
    bancaChave(concurso.banca_nome),
  );
  const supabase = await criarClienteServidor();
  const dados = { ...r.data, relevancia, status: "confirmada" as const };
  if (cpId) {
    if (!(await provaDoUsuario(cpId))) return { mensagem: "Prova não encontrada." };
    const { error } = await supabase.from("concurso_provas").update(dados).eq("id", cpId);
    if (error) return { mensagem: "Não foi possível salvar a prova." };
  } else {
    const { data, error } = await supabase
      .from("concurso_provas")
      .insert({ ...dados, concurso_id: concursoId, origem: "envio_usuario" })
      .select("id")
      .single();
    if (error || !data) return { mensagem: "Não foi possível salvar a prova." };
    cpId = data.id;
  }
  revalidatePath(`/concursos/${concursoId}/provas`);
  return { cpId: cpId!, mensagem: "Prova salva." };
}

export async function descartarProva(cpId: string): Promise<Resultado> {
  await exigirUsuario();
  const cp = await provaDoUsuario(cpId);
  if (!cp) return { ok: false, mensagem: "Prova não encontrada." };
  const supabase = await criarClienteServidor();
  await supabase.from("concurso_provas").update({ status: "descartada" }).eq("id", cpId);
  revalidatePath(`/concursos/${cp.concurso_id}/provas`);
  return { ok: true, mensagem: "Prova descartada." };
}

export async function removerProva(cpId: string): Promise<Resultado> {
  const usuario = await exigirUsuario();
  const cp = await provaDoUsuario(cpId);
  if (!cp) return { ok: false, mensagem: "Prova não encontrada." };
  const supabase = await criarClienteServidor();
  const { data: arquivos } = await supabase.storage.from("provas").list(`${usuario.id}/${cpId}`);
  if (arquivos?.length) await supabase.storage.from("provas").remove(arquivos.map((a) => `${usuario.id}/${cpId}/${a.name}`));
  await supabase.from("concurso_provas").delete().eq("id", cpId);
  revalidatePath(`/concursos/${cp.concurso_id}/provas`);
  return { ok: true, mensagem: "Prova removida." };
}

// ---------------------------------------------------------------------------
// Arquivos: prova e gabaritos
// ---------------------------------------------------------------------------
const TIPOS = ["prova", "gabarito_preliminar", "gabarito_definitivo"] as const;
type TipoArquivo = (typeof TIPOS)[number];

/** Escolhe, num arquivo com vários gabaritos, o do caderno já enviado (tipo e cargo). */
async function gabaritoDaProva(cpId: string, variantes: ReturnType<typeof lerGabaritos>): Promise<Gabarito | null> {
  const supabase = await criarClienteServidor();
  const [{ data: cp }, { data: caderno }, { data: questoes }] = await Promise.all([
    supabase.from("concurso_provas").select("nome, cargo").eq("id", cpId).single(),
    supabase.from("prova_arquivos").select("storage_path").eq("concurso_prova_id", cpId).eq("tipo", "prova").eq("status_extracao", "concluida").maybeSingle(),
    supabase.from("questoes").select("numero_na_prova").eq("concurso_prova_id", cpId),
  ]);
  if (!questoes?.length) return null;
  let capa = cp?.nome ?? "";
  if (caderno?.storage_path) {
    const { data: arquivo } = await supabase.storage.from("provas").download(caderno.storage_path);
    const leitura = arquivo ? await extrairTextoPdf(new Uint8Array(await arquivo.arrayBuffer())) : null;
    if (leitura?.status === "concluida") capa = leitura.texto.slice(0, 6000);
  }
  return escolherGabarito(variantes, { numeros: questoes.map((q) => q.numero_na_prova ?? -1), capa, cargo: cp?.cargo });
}

async function registrarArquivo(cpId: string, tipo: TipoArquivo, nome: string, sha: string, bytes: Uint8Array, userId: string): Promise<Resultado> {
  const supabase = await criarClienteServidor();
  const admin = criarClienteAdmin();
  const caminho = `${userId}/${cpId}/${tipo}-${sha}.pdf`;
  const leitura = await extrairTextoPdf(bytes, {
    minimoCaracteres: tipo === "prova" ? undefined : 10,
    mensagemSemTexto: "O PDF parece ser uma imagem escaneada, sem texto selecionável. Envie a versão oficial em PDF com texto.",
  });
  const base = { concurso_prova_id: cpId, tipo, storage_path: caminho, nome_arquivo: nome.slice(0, 150) || `${tipo}.pdf`, sha256: sha };

  if (leitura.status !== "concluida") {
    await supabase.from("prova_arquivos").upsert(
      { ...base, status_extracao: leitura.status, erro_extracao: leitura.erro, paginas: leitura.paginas ?? null },
      { onConflict: "concurso_prova_id,tipo" },
    );
    await supabase.storage.from("provas").remove([caminho]);
    return { ok: false, mensagem: leitura.erro };
  }

  const { data: cp } = await supabase.from("concurso_provas").select("ano").eq("id", cpId).single();

  if (tipo === "prova") {
    const { questoes, avisos } = extrairQuestoes(leitura.texto);
    if (!questoes.length) {
      await supabase.from("prova_arquivos").upsert({ ...base, status_extracao: "falhou", erro_extracao: avisos[0], paginas: leitura.paginas }, { onConflict: "concurso_prova_id,tipo" });
      return { ok: false, mensagem: "Não encontramos questões numeradas neste PDF. Confira se é o caderno de questões." };
    }
    // Substitui as questões anteriores desta prova (mesmo dono). Classificações manuais de
    // questões idênticas são preservadas pelo hash.
    const linhas = await Promise.all(
      questoes.map(async (q) => ({
        owner_user_id: userId,
        concurso_prova_id: cpId,
        origem: "oficial" as const,
        tipo: q.tipo,
        enunciado: q.enunciado,
        alternativas: q.tipo === "multipla_escolha" ? q.alternativas : null,
        disciplina_chave: q.secao ? chave(q.secao) : "",
        assunto_chave: "",
        numero_na_prova: q.numero,
        ano: cp?.ano ?? null,
        content_hash: await sha256Hex(new TextEncoder().encode(`${cpId}|${q.numero}|${q.enunciado}`)),
      })),
    );
    const hashes = linhas.map((l) => l.content_hash);
    const { data: existentes } = await admin.from("questoes").select("id, content_hash").eq("concurso_prova_id", cpId).eq("owner_user_id", userId);
    const remover = (existentes ?? []).filter((q) => !hashes.includes(q.content_hash)).map((q) => q.id);
    if (remover.length) await admin.from("questoes").delete().in("id", remover);
    const ja = new Set((existentes ?? []).map((q) => q.content_hash));
    const novas = linhas.filter((l) => !ja.has(l.content_hash));
    if (novas.length) {
      const { error } = await admin.from("questoes").insert(novas);
      if (error) return { ok: false, mensagem: "Não foi possível guardar as questões extraídas." };
    }
    await supabase.from("prova_arquivos").upsert(
      { ...base, status_extracao: "concluida", erro_extracao: avisos[0] ?? null, paginas: leitura.paginas, questoes_extraidas: questoes.length },
      { onConflict: "concurso_prova_id,tipo" },
    );
  } else {
    // Um arquivo pode trazer os gabaritos de vários cargos ou tipos: usar o errado é pior do que não ter
    const variantes = lerGabaritos(leitura.texto);
    const g = variantes.length > 1 ? await gabaritoDaProva(cpId, variantes) : (variantes[0]?.respostas ?? null);
    if (!g?.size) {
      const erro = variantes.length > 1
        ? `O arquivo tem ${variantes.length} gabaritos e não deu para saber qual é o desta prova. Envie primeiro o caderno de questões e confira o cargo.`
        : "Não encontramos respostas neste gabarito.";
      await supabase.from("prova_arquivos").upsert({ ...base, status_extracao: "falhou", erro_extracao: erro, paginas: leitura.paginas }, { onConflict: "concurso_prova_id,tipo" });
      return { ok: false, mensagem: erro };
    }
    await supabase.from("prova_arquivos").upsert(
      { ...base, status_extracao: "concluida", erro_extracao: null, paginas: leitura.paginas, gabarito: Object.fromEntries(g) },
      { onConflict: "concurso_prova_id,tipo" },
    );
  }
  await aplicarGabaritos(cpId, userId);
  return { ok: true, mensagem: tipo === "prova" ? "Questões extraídas." : "Gabarito lido." };
}

/** Navegador já enviou o PDF ao armazenamento; o servidor confere e processa. */
export async function processarArquivoProva(cpId: string, tipo: string, sha: string, nome: string): Promise<Resultado> {
  const usuario = await exigirUsuario();
  if (!(TIPOS as readonly string[]).includes(tipo) || !/^[0-9a-f]{64}$/.test(sha)) return { ok: false, mensagem: "Envio inválido." };
  const cp = await provaDoUsuario(cpId);
  if (!cp) return { ok: false, mensagem: "Prova não encontrada." };
  const supabase = await criarClienteServidor();
  const caminho = `${usuario.id}/${cpId}/${tipo}-${sha}.pdf`;
  const { data: arquivo } = await supabase.storage.from("provas").download(caminho);
  if (!arquivo) return { ok: false, mensagem: "Não encontramos o arquivo enviado. Tente novamente." };
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  if ((await sha256Hex(bytes)) !== sha) {
    await supabase.storage.from("provas").remove([caminho]);
    return { ok: false, mensagem: "O arquivo chegou corrompido. Tente novamente." };
  }
  const r = await registrarArquivo(cpId, tipo as TipoArquivo, nome, sha, bytes, usuario.id);
  if (r.ok) await classificarQuestoesDoConcurso(cp.concurso_id);
  revalidatePath(`/concursos/${cp.concurso_id}/provas`);
  return r;
}

/** Baixa o PDF da prova a partir do link público (com proteções) e processa. */
export async function baixarProvaDoLink(cpId: string): Promise<Resultado> {
  const usuario = await exigirUsuario();
  const cp = await provaDoUsuario(cpId);
  if (!cp?.link) return { ok: false, mensagem: "Esta prova não tem link." };
  let bytes: Uint8Array;
  try {
    bytes = await baixarPdfPublico(cp.link);
  } catch (e) {
    return { ok: false, mensagem: e instanceof Error ? e.message : "Não foi possível baixar o arquivo." };
  }
  const sha = await sha256Hex(bytes);
  const supabase = await criarClienteServidor();
  const caminho = `${usuario.id}/${cpId}/prova-${sha}.pdf`;
  const { error } = await supabase.storage.from("provas").upload(caminho, bytes, { contentType: "application/pdf" });
  if (error && !/exist|duplicate/i.test(error.message)) return { ok: false, mensagem: "Não foi possível guardar o arquivo." };
  const r = await registrarArquivo(cpId, "prova", decodeURIComponent(cp.link.split("/").pop() ?? "prova.pdf"), sha, bytes, usuario.id);
  if (r.ok) await classificarQuestoesDoConcurso(cp.concurso_id);
  revalidatePath(`/concursos/${cp.concurso_id}/provas`);
  return r;
}

async function aplicarGabaritos(cpId: string, userId: string) {
  const supabase = await criarClienteServidor();
  const admin = criarClienteAdmin();
  const { data: arquivos } = await supabase.from("prova_arquivos").select("tipo, gabarito").eq("concurso_prova_id", cpId).neq("tipo", "prova");
  const paraMapa = (tipo: string): Gabarito | undefined => {
    const g = arquivos?.find((a) => a.tipo === tipo)?.gabarito as Record<string, string> | undefined;
    return g ? new Map(Object.entries(g).map(([k, v]) => [Number(k), v])) : undefined;
  };
  const p = paraMapa("gabarito_preliminar");
  const d = paraMapa("gabarito_definitivo");
  const { data: questoes } = await supabase.from("questoes").select("id, numero_na_prova, tipo").eq("concurso_prova_id", cpId);
  for (const q of questoes ?? []) {
    const c = combinarGabarito(q.numero_na_prova ?? -1, p, d);
    let resposta = c.resposta;
    let observacao = c.observacao;
    if (q.tipo === "certo_errado" && resposta && !["C", "E"].includes(resposta)) {
      observacao = `Resposta "${resposta}" incompatível com item de certo/errado.`;
      resposta = null;
    }
    await admin
      .from("questoes")
      .update({ gabarito: resposta, gabarito_status: resposta || c.status === "anulada" ? c.status : "desconhecido", gabarito_observacao: observacao })
      .eq("id", q.id)
      .eq("owner_user_id", userId);
  }
}

// ---------------------------------------------------------------------------
// Classificação das questões nos assuntos do edital
// ---------------------------------------------------------------------------
async function classificarQuestoesDoConcurso(concursoId: string) {
  const supabase = await criarClienteServidor();
  const [{ data: disciplinas }, { data: assuntos }, { data: cps }] = await Promise.all([
    supabase.from("disciplinas").select("id, nome").eq("concurso_id", concursoId),
    supabase.from("assuntos").select("id, nome, disciplina_id, disciplinas!inner(concurso_id)").eq("disciplinas.concurso_id", concursoId).is("parent_id", null),
    supabase.from("concurso_provas").select("id").eq("concurso_id", concursoId).neq("status", "descartada"),
  ]);
  if (!cps?.length) return;
  const { data: questoes } = await supabase
    .from("questoes")
    .select("id, enunciado, alternativas, disciplina_chave")
    .in("concurso_prova_id", cps.map((c) => c.id));
  const { data: manuais } = await supabase.from("questao_assuntos").select("questao_id, metodo, assunto_id").eq("concurso_id", concursoId).in("metodo", ["usuario", "ia"]);
  // A classificação da IA vale mais que a por palavras, enquanto o assunto dela existir
  const fixas = new Set((manuais ?? []).filter((m) => m.metodo === "usuario" || m.assunto_id).map((m) => m.questao_id));
  const refsA = (assuntos ?? []).map((a) => ({ id: a.id, nome: a.nome, disciplinaId: a.disciplina_id }));

  const linhas = (questoes ?? [])
    .filter((q) => !fixas.has(q.id))
    .map((q) => {
      const alts = (q.alternativas as { texto: string }[] | null)?.map((a) => a.texto).join(" ") ?? "";
      const c = classificarQuestao(`${q.enunciado} ${alts}`, q.disciplina_chave || null, disciplinas ?? [], refsA);
      return { questao_id: q.id, concurso_id: concursoId, disciplina_id: c.disciplinaId, assunto_id: c.assuntoId, metodo: "regras", confianca: c.confianca };
    });
  if (linhas.length) await supabase.from("questao_assuntos").upsert(linhas, { onConflict: "questao_id,concurso_id" });
}

export async function reclassificarQuestoes(concursoId: string): Promise<Resultado> {
  await exigirUsuario();
  if (!(await concursoDoUsuario(concursoId))) return { ok: false, mensagem: "Concurso não encontrado." };
  await classificarQuestoesDoConcurso(concursoId);
  revalidatePath(`/concursos/${concursoId}/provas`);
  return { ok: true, mensagem: "Questões classificadas novamente (as que você corrigiu foram mantidas)." };
}

export async function corrigirAssuntoDaQuestao(concursoId: string, questaoId: string, assuntoId: string | null): Promise<Resultado> {
  await exigirUsuario();
  if (!uuid.safeParse(questaoId).success || (assuntoId && !uuid.safeParse(assuntoId).success)) return { ok: false, mensagem: "Dados inválidos." };
  const supabase = await criarClienteServidor();
  let disciplinaId: string | null = null;
  if (assuntoId) {
    const { data } = await supabase.from("assuntos").select("disciplina_id").eq("id", assuntoId).maybeSingle();
    if (!data) return { ok: false, mensagem: "Assunto não encontrado." };
    disciplinaId = data.disciplina_id;
  }
  const { error } = await supabase
    .from("questao_assuntos")
    .upsert({ questao_id: questaoId, concurso_id: concursoId, assunto_id: assuntoId, disciplina_id: disciplinaId, metodo: "usuario", confianca: 1 }, { onConflict: "questao_id,concurso_id" });
  if (error) return { ok: false, mensagem: "Não foi possível salvar." };
  return { ok: true, mensagem: "Assunto da questão atualizado." };
}

// ---------------------------------------------------------------------------
// Análise de incidência
// ---------------------------------------------------------------------------
export async function calcularAnalise(concursoId: string): Promise<Resultado> {
  await exigirUsuario();
  const concurso = await concursoDoUsuario(concursoId);
  if (!concurso) return { ok: false, mensagem: "Concurso não encontrado." };
  const supabase = await criarClienteServidor();
  const [{ data: disciplinas }, { data: assuntos }, { data: cps }, { data: classif }] = await Promise.all([
    supabase.from("disciplinas").select("id, nome, peso, qtd_questoes_prevista").eq("concurso_id", concursoId).order("ordem"),
    supabase.from("assuntos").select("id, nome, disciplina_id, disciplinas!inner(concurso_id)").eq("disciplinas.concurso_id", concursoId).is("parent_id", null),
    supabase.from("concurso_provas").select("id, ano, relevancia, banca_nome, mesmo_cargo, mesmo_orgao, mesma_area").eq("concurso_id", concursoId).eq("status", "confirmada"),
    supabase.from("questao_assuntos").select("questao_id, disciplina_id, assunto_id, questoes!inner(concurso_prova_id)").eq("concurso_id", concursoId),
  ]);
  if (!disciplinas?.length) return { ok: false, mensagem: "Cadastre as disciplinas do edital antes de calcular a análise." };

  // Só entram provas que têm questões extraídas
  const comQuestoes = new Set((classif ?? []).map((c) => (c.questoes as unknown as { concurso_prova_id: string }).concurso_prova_id));
  const provas = (cps ?? [])
    .filter((p) => comQuestoes.has(p.id))
    .map((p) => ({
      id: p.id, relevancia: p.relevancia, ano: p.ano, bancaNome: p.banca_nome, bancaChave: bancaChave(p.banca_nome),
      mesmoCargo: p.mesmo_cargo, mesmoOrgao: p.mesmo_orgao, mesmaArea: p.mesma_area,
    }));
  const amostra = selecionarProvas(provas, bancaChave(concurso.banca_nome));
  const selecionadas = new Set(amostra.selecionadas);

  const resultado = calcularIncidencia({
    hoje: hojeBrasil(),
    dataProva: concurso.data_prova,
    disciplinas: disciplinas.map((d) => ({ id: d.id, nome: d.nome, peso: d.peso === null ? null : Number(d.peso), qtdPrevista: d.qtd_questoes_prevista })),
    assuntos: (assuntos ?? []).map((a) => ({ id: a.id, nome: a.nome, disciplinaId: a.disciplina_id })),
    provas: provas.filter((p) => selecionadas.has(p.id)).map((p) => ({ id: p.id, ano: p.ano, relevancia: p.relevancia })),
    questoes: (classif ?? []).map((c) => ({
      provaId: (c.questoes as unknown as { concurso_prova_id: string }).concurso_prova_id,
      disciplinaId: c.disciplina_id,
      assuntoId: c.assunto_id,
    })),
  });

  const { error } = await supabase.from("analises_incidencia").insert({
    concurso_id: concursoId,
    total_provas: resultado.totalProvas,
    total_questoes: resultado.totalQuestoes,
    confianca: resultado.confianca,
    resultado: { ...resultado, avisos: [...amostra.avisos, ...resultado.avisos], bancas: amostra.bancas },
  });
  if (error) return { ok: false, mensagem: "Não foi possível salvar a análise." };
  revalidatePath(`/concursos/${concursoId}/analise`);
  return { ok: true, mensagem: "Análise calculada." };
}
