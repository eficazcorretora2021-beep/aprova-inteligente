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
import { obterProvedorBusca, LIMITE_BUSCAS_DIA, VALIDADE_CACHE_BUSCA_DIAS } from "@/lib/busca/config";
import { classificarResultados, montarConsultas } from "@/lib/busca/consultas";
import { BuscaIndisponivel, type ResultadoBusca } from "@/lib/busca/tipos";
import { baixarPdfPublico } from "@/lib/busca/baixar-pdf";
import { extrairQuestoes } from "./extrair-questoes";
import { combinarGabarito, lerGabarito, type Gabarito } from "./gabarito";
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
// Pesquisa automática
// ---------------------------------------------------------------------------
export type ResultadoPesquisa = Resultado & { configurado: boolean; novas?: number; reaproveitadas?: number };

export async function pesquisarProvas(concursoId: string): Promise<ResultadoPesquisa> {
  const usuario = await exigirUsuario();
  const concurso = await concursoDoUsuario(concursoId);
  if (!concurso) return { ok: false, configurado: true, mensagem: "Concurso não encontrado." };

  const provedor = obterProvedorBusca();
  if (!provedor)
    return {
      ok: false,
      configurado: false,
      mensagem: "A pesquisa automática ainda não está configurada (falta a chave do serviço de busca). Você pode adicionar provas enviando o PDF.",
    };

  const admin = criarClienteAdmin();
  const supabase = await criarClienteServidor();
  const desde = new Date(Date.now() - 86_400_000).toISOString();
  const { count: usadas } = await admin
    .from("uso_ia")
    .select("id", { count: "exact", head: true })
    .eq("user_id", usuario.id)
    .eq("operacao", "busca_web")
    .eq("reaproveitado_cache", false)
    .gte("created_at", desde);

  const resultados: ResultadoBusca[] = [];
  let reaproveitadas = 0;
  let falha: string | null = null;
  let feitas = usadas ?? 0;

  for (const consulta of montarConsultas(concurso)) {
    const chaveCache = await sha256Hex(new TextEncoder().encode(`busca:${provedor.nome}:${consulta.toLowerCase()}`));
    const { data: cache } = await admin.from("cache_ia").select("resultado, expira_em, acessos").eq("chave", chaveCache).maybeSingle();
    if (cache && (!cache.expira_em || cache.expira_em > new Date().toISOString())) {
      resultados.push(...(cache.resultado as ResultadoBusca[]));
      reaproveitadas++;
      await admin.from("cache_ia").update({ acessos: (cache.acessos ?? 0) + 1 }).eq("chave", chaveCache);
      await admin.from("uso_ia").insert({ user_id: usuario.id, operacao: "busca_web", provedor: provedor.nome, reaproveitado_cache: true, custo_estimado_usd: 0 });
      continue;
    }
    if (feitas >= LIMITE_BUSCAS_DIA) {
      falha = `Limite diário de ${LIMITE_BUSCAS_DIA} pesquisas atingido. Tente amanhã ou adicione provas pelo PDF.`;
      break;
    }
    const inicio = Date.now();
    try {
      const r = await provedor.buscar(consulta, 20);
      feitas++;
      resultados.push(...r);
      await admin.from("cache_ia").upsert({
        chave: chaveCache,
        operacao: "busca_web",
        modelo: provedor.nome,
        resultado: r,
        expira_em: new Date(Date.now() + VALIDADE_CACHE_BUSCA_DIAS * 86_400_000).toISOString(),
      });
      await admin.from("uso_ia").insert({
        user_id: usuario.id, operacao: "busca_web", provedor: provedor.nome,
        custo_estimado_usd: provedor.custoPorConsultaUsd, duracao_ms: Date.now() - inicio,
      });
    } catch (e) {
      const msg = e instanceof BuscaIndisponivel ? e.message : "Falha inesperada na pesquisa.";
      await admin.from("uso_ia").insert({ user_id: usuario.id, operacao: "busca_web", provedor: provedor.nome, erro: msg, duracao_ms: Date.now() - inicio });
      falha = msg;
      if (e instanceof BuscaIndisponivel && !e.temporario) break;
    }
  }

  const fontes = classificarResultados(resultados, Number(hojeBrasil().slice(0, 4))).slice(0, 15);
  let novas = 0;
  for (const f of fontes) {
    const { data: fonte } = await admin
      .from("fontes")
      .upsert({ url: f.url, dominio: f.dominio, tipo: f.tipo, confiabilidade: f.confiabilidade, consultado_em: new Date().toISOString() }, { onConflict: "url" })
      .select("id")
      .single();
    if (!fonte) continue;
    let { data: prova } = await admin.from("provas").select("id").eq("fonte_id", fonte.id).maybeSingle();
    if (!prova) {
      ({ data: prova } = await admin
        .from("provas")
        .insert({ nome: f.titulo.slice(0, 200), banca_nome: f.banca, ano: f.ano, fonte_id: fonte.id, confiabilidade: f.confiabilidade })
        .select("id")
        .single());
    }
    if (!prova) continue;
    const { error } = await supabase.from("concurso_provas").insert({
      concurso_id: concursoId,
      prova_id: prova.id,
      nome: f.titulo.slice(0, 200),
      ano: f.ano,
      banca_nome: f.banca,
      link: f.url,
      relevancia: 1,
      origem: "busca",
      status: "candidata",
      motivo: `Encontrada em ${f.dominio} (confiabilidade ${f.confiabilidade}/5${f.ehPdf ? ", PDF" : ""}).`,
    });
    if (!error) novas++;
  }

  revalidatePath(`/concursos/${concursoId}/provas`);
  if (!fontes.length)
    return { ok: !falha, configurado: true, novas: 0, reaproveitadas, mensagem: falha ?? "A pesquisa não encontrou provas confiáveis. Adicione provas pelo PDF, se tiver." };
  return {
    ok: true,
    configurado: true,
    novas,
    reaproveitadas,
    mensagem: `${novas} nova(s) prova(s) encontrada(s) para você conferir.${falha ? ` Atenção: ${falha}` : ""}`,
  };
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
    const g = lerGabarito(leitura.texto);
    if (!g.size) {
      await supabase.from("prova_arquivos").upsert({ ...base, status_extracao: "falhou", erro_extracao: "Nenhuma resposta encontrada.", paginas: leitura.paginas }, { onConflict: "concurso_prova_id,tipo" });
      return { ok: false, mensagem: "Não encontramos respostas neste gabarito." };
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
  const { data: manuais } = await supabase.from("questao_assuntos").select("questao_id").eq("concurso_id", concursoId).eq("metodo", "usuario");
  const fixas = new Set((manuais ?? []).map((m) => m.questao_id));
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
