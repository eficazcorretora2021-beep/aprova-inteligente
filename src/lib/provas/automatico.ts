"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { criarClienteServidor } from "@/lib/supabase/server";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { exigirUsuario } from "@/lib/auth/sessao";
import { hojeBrasil } from "@/lib/datas";
import { chave, normalizarTexto } from "@/lib/edital/texto";
import { extrairTextoPdf, sha256Hex } from "@/lib/edital/pdf";
import { interpretarEdital } from "@/lib/edital/interpretar";
import { lerEditalComIA } from "@/lib/edital/ler-com-ia";
import { montarArvore, paraEditavel, type NoArvore } from "@/lib/concursos/arvore";
import { executarIA } from "@/lib/ia/executar";
import { obterProvedorIA } from "@/lib/ia/config";
import { obterProvedorBusca, LIMITE_BUSCAS_DIA } from "@/lib/busca/config";
import { classificarResultados } from "@/lib/busca/consultas";
import { ehPdf, extrairLinks, fonteOficial, paginaDoConcurso } from "@/lib/busca/oficiais";
import { baixarPaginaPublica, baixarPdfPublico } from "@/lib/busca/baixar-pdf";
import { BuscaIndisponivel, type ResultadoBusca } from "@/lib/busca/tipos";
import { classificarQuestao } from "./classificar";
import { combinarGabarito, escolherGabarito, lerGabaritos, type Gabarito } from "./gabarito";
import {
  SCHEMA_DESCOBERTA, SISTEMA_DESCOBERTA, filtrarArquivos, mencionaOrgao, pedidoDescoberta, validarDescoberta, type ArquivoAchado, type Descoberta,
} from "./descobrir";
import { MAX_CONCURSOS, SCHEMA_HISTORICO, SISTEMA_HISTORICO, consultasDoHistorico, pedidoHistorico, validarHistorico, type Historico } from "./historico";
import { SCHEMA_CARGOS, SISTEMA_CARGOS, VERSAO_CARGOS, pedidoCargos, validarCargos, type CargoDoEdital } from "./cargos";
import {
  SCHEMA_APOIOS, SCHEMA_CLASSIFICACAO, SISTEMA_ESTRUTURA, VERSAO_ESTRUTURA, montarQuestoes, pedidoApoios, pedidoEstrutura, validarApoios, validarClassificacao, type ConteudoConcurso,
} from "./estrutura-ia";

const uuid = z.uuid();
const endereco = z.string().max(2000).refine(fonteOficial, "Endereço não permitido.");
const MAX_PAGINAS = 10;

export type LinkManual = { titulo: string; url: string; dominio: string };
export type ResultadoDescoberta = { ok: boolean; mensagem: string; descoberta?: Descoberta; links?: LinkManual[] };

// ---------------------------------------------------------------------------
// 1. Descobrir as provas a partir do nome
// ---------------------------------------------------------------------------
const esquemaProcura = z.object({
  nome: z.string().trim().min(2, "Escreva o nome do concurso.").max(200),
  cargo: z.string().trim().max(200).nullable(),
  /** Órgão já identificado: faz só uma consulta, dirigida ao cargo. */
  orgao: z.string().trim().min(2).max(200).nullish(),
});

/**
 * Procura todas as provas anteriores do concurso nos sites das bancas. Nada da resposta da
 * busca é gravado: ela só indica quais páginas abrir (ver ADR-041).
 */
export async function descobrirProvas(dados: z.input<typeof esquemaProcura>): Promise<ResultadoDescoberta> {
  const usuario = await exigirUsuario();
  const p = esquemaProcura.safeParse(dados);
  if (!p.success) return { ok: false, mensagem: p.error.issues[0].message };
  const { nome } = p.data;
  const cargo = p.data.cargo || null;
  const provedor = obterProvedorBusca();
  if (!provedor || !obterProvedorIA())
    return { ok: false, mensagem: "A busca automática ainda não está configurada. Você pode adicionar provas enviando o PDF." };

  const admin = criarClienteAdmin();
  const desde = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await admin.from("uso_ia").select("id", { count: "exact", head: true }).eq("user_id", usuario.id).eq("operacao", "busca_web").gte("created_at", desde);
  if ((count ?? 0) + (p.data.orgao ? 1 : MAX_CONCURSOS + 2) > LIMITE_BUSCAS_DIA)
    return { ok: false, mensagem: "Você já fez o máximo de buscas de hoje (o serviço é gratuito e tem limite). Tente de novo amanhã." };

  let falha: string | null = null;
  const pesquisar = async (texto: string, limite: number, dominios?: string[]): Promise<ResultadoBusca[]> => {
    const inicio = Date.now();
    const uso = { user_id: usuario.id, operacao: "busca_web", provedor: provedor.nome };
    try {
      const r = await provedor.buscar(texto, limite, dominios);
      await admin.from("uso_ia").insert({ ...uso, custo_estimado_usd: provedor.custoPorConsultaUsd, duracao_ms: Date.now() - inicio });
      return r;
    } catch (e) {
      falha = e instanceof BuscaIndisponivel ? e.message : "Falha inesperada na pesquisa.";
      await admin.from("uso_ia").insert({ ...uso, erro: falha, duracao_ms: Date.now() - inicio });
      return [];
    }
  };
  const anoAtual = Number(hojeBrasil().slice(0, 4));

  // Primeiro as notícias: que órgão é, quais concursos já fez e com qual banca
  let historico: Historico = { orgao: p.data.orgao ?? nome, nomes: [...new Set([nome, p.data.orgao ?? nome])], concursos: [] };
  let gerais: ResultadoBusca[] = [];
  if (!p.data.orgao) {
    gerais = await pesquisar(`último concurso ${nome} banca organizadora provas aplicadas concursos anteriores`, 15);
    const h = await executarIA<Historico>({
      userId: usuario.id,
      operacao: "historico_concurso",
      entrada: { nome: chave(nome) },
      usarCache: false, // os termos da busca não permitem guardar a resposta
      pedido: { sistema: SISTEMA_HISTORICO, usuario: pedidoHistorico(nome, gerais, anoAtual), schema: SCHEMA_HISTORICO, maxTokens: 4_000 },
      validar: (d) => validarHistorico(d, { nome, noticias: gerais, anoAtual }),
    });
    if (h.ok) historico = h.dados;
  }
  const respostas = [...(await Promise.all(consultasDoHistorico(historico, cargo).map((c) => pesquisar(c.texto, c.dominios.length === 1 ? 10 : 20, c.dominios)))), gerais];
  if (respostas.every((r) => !r.length)) return { ok: false, mensagem: falha ?? `Não encontramos provas de "${nome}". Confira o nome ou escreva por extenso.` };

  // Intercala as consultas, para as primeiras páginas de cada uma serem abertas
  const todos: ResultadoBusca[] = [];
  for (let i = 0; i < 20; i++) for (const r of respostas) if (r[i] && !todos.some((t) => t.url === r[i].url)) todos.push(r[i]);

  const paginas = [...new Set(todos.map((r) => paginaDoConcurso(r.url)).filter((u): u is string => Boolean(u)))].slice(0, MAX_PAGINAS);
  const arquivos: ArquivoAchado[] = [];
  const abertas = await Promise.allSettled(paginas.map(async (u) => ({ pedida: u, ...(await baixarPaginaPublica(u)) })));
  for (const a of abertas) {
    if (a.status !== "fulfilled") continue;
    const { titulo, links } = extrairLinks(a.value.html, a.value.url);
    const slug = new URL(a.value.url).pathname.split("/").filter(Boolean).pop() ?? "";
    arquivos.push(...links.filter((l) => fonteOficial(l.url)).map((l) => ({ ...l, pagina: `${titulo} (${slug})` })));
  }
  arquivos.push(...todos.filter((r) => ehPdf(r.url) && fonteOficial(r.url)).map((r) => ({ url: r.url, rotulo: r.titulo.slice(0, 200), contexto: r.trecho.slice(0, 400), pagina: new URL(r.url).hostname })));

  const lista = filtrarArquivos(arquivos);
  const noticias = [...gerais, ...todos.filter((r) => !gerais.includes(r))].slice(0, 25);
  const links = classificarResultados(todos, anoAtual)
    .filter((f) => f.confiabilidade >= 3)
    .slice(0, 6)
    .map((f) => ({ titulo: f.titulo, url: f.url, dominio: f.dominio }));

  const r = await executarIA<Descoberta>({
    userId: usuario.id,
    operacao: "descobrir_provas",
    entrada: { nome: chave(nome), cargo: chave(cargo ?? "") },
    usarCache: false, // os termos da busca não permitem guardar a resposta
    pedido: { sistema: SISTEMA_DESCOBERTA, usuario: pedidoDescoberta({ nome, orgao: historico.orgao, cargo, arquivos: lista, noticias }), schema: SCHEMA_DESCOBERTA, maxTokens: 16_000 },
    validar: (d) => validarDescoberta(d, { nome, cargo, arquivos: lista, noticias, anoAtual, historico }),
  });
  if (!r.ok) return { ok: false, mensagem: r.mensagem, links };
  const total = r.dados.grupos.reduce((t, g) => t + g.provas.length, 0);
  // Sem prova, mas com cargos ou edital: a pessoa ainda pode ver os cargos e escolher um
  if (!total && !cargo && (r.dados.grupos.length || r.dados.edital)) return { ok: true, mensagem: "Não achamos provas, mas achamos os cargos.", descoberta: r.dados, links };
  if (!total) return { ok: false, mensagem: "Não achamos provas que possam ser baixadas dos sites oficiais. Veja os links abaixo: você pode baixar o PDF e enviar aqui.", descoberta: r.dados, links };
  return { ok: true, mensagem: `Encontramos ${total} prova(s).`, descoberta: r.dados, links };
}

/** Todos os cargos do edital, com a escolaridade, para quem não sabe a qual cargo concorrer. */
export async function listarCargosDoEdital(url: string, nomesOrgao: string[]): Promise<{ ok: boolean; cargos: CargoDoEdital[] }> {
  const usuario = await exigirUsuario();
  const p = z.object({ url: endereco, nomesOrgao: esquemaProva.shape.nomesOrgao }).safeParse({ url, nomesOrgao });
  if (!p.success) return { ok: false, cargos: [] };
  try {
    const bytes = await baixarPdfPublico(p.data.url);
    const leitura = await extrairTextoPdf(bytes);
    if (leitura.status !== "concluida" || !mencionaOrgao(leitura.texto, p.data.nomesOrgao)) return { ok: false, cargos: [] };
    const texto = normalizarTexto(leitura.texto);
    const r = await executarIA({
      userId: usuario.id,
      operacao: "cargos_edital",
      entrada: { sha: await sha256Hex(bytes), versao: VERSAO_CARGOS },
      pedido: { sistema: SISTEMA_CARGOS, usuario: pedidoCargos(texto), schema: SCHEMA_CARGOS, maxTokens: 16_000 },
      validar: (d) => validarCargos(d, texto),
      validadeDias: 180,
    });
    return r.ok ? { ok: true, cargos: r.dados.cargos_do_edital } : { ok: false, cargos: [] };
  } catch {
    return { ok: false, cargos: [] };
  }
}

// ---------------------------------------------------------------------------
// 2. Cadastrar o concurso só com o nome
// ---------------------------------------------------------------------------
const esquemaRapido = z.object({
  nome: z.string().trim().min(2).max(200),
  cargo: z.string().trim().min(1).max(200),
  orgao: z.string().trim().max(200).nullable(),
  banca: z.string().trim().max(120).nullable(),
});

/** Rotina padrão (2 h por dia, segunda a sexta), que a pessoa ajusta depois em "Editar dados". */
export async function criarConcursoRapido(dados: z.input<typeof esquemaRapido>): Promise<{ ok: boolean; mensagem: string; concursoId?: string }> {
  await exigirUsuario();
  const p = esquemaRapido.safeParse(dados);
  if (!p.success) return { ok: false, mensagem: "Dados inválidos." };
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("concursos")
    .insert({
      nome: p.data.nome, cargo: p.data.cargo, orgao: p.data.orgao, banca_nome: p.data.banca,
      horas_por_dia: 2, dias_semana: [1, 2, 3, 4, 5], nivel_inicial: "iniciante", data_inicio: hojeBrasil(),
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, mensagem: "Não foi possível cadastrar o concurso. Tente novamente." };
  await supabase.from("registro_operacoes").insert({ acao: "concurso_criado", entidade: "concursos", entidade_id: data.id });
  revalidatePath("/painel");
  return { ok: true, mensagem: "Concurso cadastrado.", concursoId: data.id };
}

async function concursoDoUsuario(id: string) {
  if (!uuid.safeParse(id).success) return null;
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("concursos").select("id, nome, cargo, orgao").eq("id", id).maybeSingle();
  return data;
}

type Supabase = Awaited<ReturnType<typeof criarClienteServidor>>;
type Disciplina = { id: string; nome: string; chave: string; peso: number | null; qtd_questoes_prevista: number | null; origem: string; assuntos: { id: string; nome: string; chave: string; parent_id: string | null }[] };

async function conteudoDoConcurso(supabase: Supabase, concursoId: string): Promise<Disciplina[]> {
  const { data } = await supabase
    .from("disciplinas")
    .select("id, nome, chave, peso, qtd_questoes_prevista, origem, assuntos(id, nome, chave, parent_id, ordem)")
    .eq("concurso_id", concursoId)
    .order("ordem")
    .order("ordem", { referencedTable: "assuntos" });
  return (data ?? []) as unknown as Disciplina[];
}

// ---------------------------------------------------------------------------
// 3. Conteúdo programático do último edital (quando a pessoa ainda não enviou um)
// ---------------------------------------------------------------------------
export async function importarConteudoDoEdital(concursoId: string, url: string): Promise<{ ok: boolean; mensagem: string }> {
  const usuario = await exigirUsuario();
  const concurso = await concursoDoUsuario(concursoId);
  if (!concurso || !endereco.safeParse(url).success) return { ok: false, mensagem: "Pedido inválido." };
  const supabase = await criarClienteServidor();
  if ((await conteudoDoConcurso(supabase, concursoId)).length) return { ok: true, mensagem: "Mantivemos o conteúdo que você já tinha." };
  try {
    const bytes = await baixarPdfPublico(url);
    const leitura = await extrairTextoPdf(bytes);
    if (leitura.status !== "concluida") return { ok: false, mensagem: leitura.erro };
    const lido = await lerEditalComIA({
      userId: usuario.id, sha: await sha256Hex(bytes), textoBruto: leitura.texto, cargo: concurso.cargo, regras: interpretarEdital(leitura.texto),
    });
    if (lido.metodo !== "ia" || !lido.disciplinas.length) return { ok: false, mensagem: "Não conseguimos ler o conteúdo deste cargo no edital anterior." };
    const a = montarArvore(paraEditavel(lido.disciplinas), lido.disciplinas.map((d) => d.nome));
    if (!a.ok) return { ok: false, mensagem: a.erro };
    const { error } = await supabase.rpc("salvar_conteudo_programatico", { p_concurso: concursoId, p_arvore: a.arvore });
    if (error) return { ok: false, mensagem: "Não foi possível salvar o conteúdo do edital anterior." };
    revalidatePath(`/concursos/${concursoId}`);
    return { ok: true, mensagem: `Conteúdo do edital anterior: ${a.arvore.length} disciplina(s).` };
  } catch (e) {
    return { ok: false, mensagem: e instanceof Error ? e.message : "Não foi possível baixar o edital anterior." };
  }
}

// ---------------------------------------------------------------------------
// 4. Baixar uma prova com o gabarito e guardar as questões
// ---------------------------------------------------------------------------
const esquemaProva = z.object({
  concursoId: uuid,
  nomesOrgao: z.array(z.string().max(200)).min(1).max(8),
  /** O conteúdo do concurso está sendo montado a partir das próprias provas (sem edital). */
  conteudoDasProvas: z.boolean(),
  prova: z.object({
    nome: z.string().trim().min(1).max(200),
    ano: z.number().int().min(1950).max(2100).nullable(),
    banca: z.string().max(120).nullable(),
    cargo: z.string().max(200),
    caderno: endereco,
    gabaritoDefinitivo: endereco.nullable(),
    gabaritoPreliminar: endereco.nullable(),
  }),
});
export type ResultadoImportacao = {
  ok: boolean;
  mensagem: string;
  /** Questões prontas para treinar (completas e com gabarito). */
  prontas: number;
  semGabarito: boolean;
  conteudoDasProvas: boolean;
};

async function lerGabaritoDaProva(url: string | null, prova: Parameters<typeof escolherGabarito>[1]) {
  if (!url) return null;
  try {
    const bytes = await baixarPdfPublico(url);
    const leitura = await extrairTextoPdf(bytes, { minimoCaracteres: 10 });
    if (leitura.status !== "concluida") return null;
    const respostas = escolherGabarito(lerGabaritos(leitura.texto), prova);
    return respostas ? { respostas, sha: await sha256Hex(bytes), paginas: leitura.paginas, url } : null;
  } catch {
    return null;
  }
}

/** Junta ao conteúdo do concurso as disciplinas e os assuntos que apareceram na prova. */
async function completarConteudo(supabase: Supabase, concursoId: string, atual: Disciplina[], itens: { disciplina: string | null; assunto: string | null }[]) {
  const arvore: NoArvore[] = atual.map((d) => ({
    nome: d.nome, chave: d.chave, qtd_questoes: d.qtd_questoes_prevista, peso: d.peso === null ? null : Number(d.peso), origem: d.origem === "edital" ? "edital" : "usuario",
    assuntos: d.assuntos.map((a) => ({ nome: a.nome, chave: a.chave, subassuntos: [] })),
  }));
  let mudou = false;
  for (const i of itens) {
    if (!i.disciplina || !i.assunto || !chave(i.disciplina) || !chave(i.assunto)) continue;
    let d = arvore.find((x) => x.chave === chave(i.disciplina!));
    if (!d) {
      if (arvore.length >= 30) continue;
      d = { nome: i.disciplina, chave: chave(i.disciplina), qtd_questoes: null, peso: null, origem: "usuario", assuntos: [] };
      arvore.push(d);
      mudou = true;
    }
    if (d.assuntos.length < 60 && !d.assuntos.some((a) => a.chave === chave(i.assunto!))) {
      d.assuntos.push({ nome: i.assunto, chave: chave(i.assunto), subassuntos: [] });
      mudou = true;
    }
  }
  if (!mudou) return atual;
  const { error } = await supabase.rpc("salvar_conteudo_programatico", { p_concurso: concursoId, p_arvore: arvore });
  return error ? atual : conteudoDoConcurso(supabase, concursoId);
}

export async function importarProvaAutomatica(dados: z.input<typeof esquemaProva>): Promise<ResultadoImportacao> {
  const usuario = await exigirUsuario();
  const nada = { prontas: 0, semGabarito: false, conteudoDasProvas: dados?.conteudoDasProvas === true };
  const p = esquemaProva.safeParse(dados);
  if (!p.success) return { ok: false, mensagem: "Pedido inválido.", ...nada };
  const { concursoId, prova, nomesOrgao } = p.data;
  const concurso = await concursoDoUsuario(concursoId);
  if (!concurso) return { ok: false, mensagem: "Concurso não encontrado.", ...nada };
  const supabase = await criarClienteServidor();
  const admin = criarClienteAdmin();

  const { data: repetida } = await supabase.from("concurso_provas").select("id, questoes(count)").eq("concurso_id", concursoId).eq("link", prova.caderno).neq("status", "descartada").limit(1).maybeSingle();
  if (repetida) {
    const total = (repetida.questoes as unknown as { count: number }[])[0]?.count ?? 0;
    return { ok: true, mensagem: "Já estava no seu concurso.", ...nada, prontas: total };
  }

  let bytes: Uint8Array;
  try {
    bytes = await baixarPdfPublico(prova.caderno);
  } catch (e) {
    return { ok: false, mensagem: e instanceof Error ? e.message : "Não foi possível baixar.", ...nada };
  }
  const leitura = await extrairTextoPdf(bytes, { mensagemSemTexto: "O PDF é uma imagem escaneada e não dá para ler o texto." });
  if (leitura.status !== "concluida") return { ok: false, mensagem: leitura.erro, ...nada };
  if (!mencionaOrgao(leitura.texto, nomesOrgao)) return { ok: false, mensagem: "O arquivo não parece ser deste concurso; ficou de fora.", ...nada };

  let conteudo = await conteudoDoConcurso(supabase, concursoId);
  const temSub = conteudo.some((d) => d.assuntos.some((a) => a.parent_id));
  const aberto = !conteudo.length || (p.data.conteudoDasProvas && !temSub);
  const base: ConteudoConcurso = conteudo.map((d) => ({ disciplina: d.nome, assuntos: d.assuntos.filter((a) => !a.parent_id).map((a) => a.nome) }));
  const sha = await sha256Hex(bytes);
  const acharApoios = (semBase: number[] = []) =>
    executarIA({
      userId: usuario.id,
      operacao: "textos_da_prova",
      entrada: { sha, versao: VERSAO_ESTRUTURA, semBase },
      pedido: { sistema: SISTEMA_ESTRUTURA, usuario: pedidoApoios(leitura.texto, semBase), schema: SCHEMA_APOIOS, maxTokens: 12_000 },
      validar: validarApoios,
      validadeDias: 180,
    });
  const [r, a] = await Promise.all([
    executarIA({
      userId: usuario.id,
      operacao: "organizar_prova",
      entrada: { sha, versao: VERSAO_ESTRUTURA, conteudo: base, aberto },
      pedido: { sistema: SISTEMA_ESTRUTURA, usuario: pedidoEstrutura(leitura.texto, base, aberto), schema: SCHEMA_CLASSIFICACAO, maxTokens: 24_000 },
      validar: validarClassificacao,
      validadeDias: 180,
    }),
    acharApoios(),
  ]);
  if (!r.ok) return { ok: false, mensagem: r.mensagem, ...nada };
  let montada = montarQuestoes(leitura.texto, { ...r.dados, apoios: a.ok ? a.dados.apoios : [] });
  // Muitas questões sem o texto delas: a IA pulou trechos. Uma única nova tentativa.
  if (montada.semBase.length > 5) {
    const outra = await acharApoios(montada.semBase);
    const nova = outra.ok ? montarQuestoes(leitura.texto, { ...r.dados, apoios: outra.dados.apoios }) : null;
    if (nova && nova.questoes.length > montada.questoes.length) montada = nova;
  }
  const { questoes, incompletas } = montada;
  if (!questoes.length) return { ok: false, mensagem: "Não conseguimos separar as questões deste caderno.", ...nada };

  const identidade = { numeros: questoes.map((q) => q.numero), capa: leitura.texto.slice(0, 6000), cargo: prova.cargo };
  const [definitivo, preliminar] = await Promise.all([lerGabaritoDaProva(prova.gabaritoDefinitivo, identidade), lerGabaritoDaProva(prova.gabaritoPreliminar, identidade)]);

  if (aberto) conteudo = await completarConteudo(supabase, concursoId, conteudo, questoes);
  const disciplinas = conteudo.map((d) => ({ id: d.id, nome: d.nome }));
  const assuntos = conteudo.flatMap((d) => d.assuntos.filter((a) => !a.parent_id).map((a) => ({ id: a.id, nome: a.nome, disciplinaId: d.id })));

  // O ano só fica se estiver escrito no caderno ou no endereço dele
  const ano = prova.ano && `${leitura.texto} ${prova.caderno}`.includes(String(prova.ano)) ? prova.ano : null;
  const { data: cp, error } = await supabase
    .from("concurso_provas")
    .insert({
      concurso_id: concursoId, nome: prova.nome, ano, banca_nome: prova.banca, orgao: concurso.orgao, cargo: prova.cargo, link: prova.caderno,
      mesmo_cargo: true, mesmo_orgao: true, mesma_area: true, relevancia: 5, status: "confirmada", origem: "busca",
    })
    .select("id")
    .single();
  if (error || !cp) return { ok: false, mensagem: "Não foi possível guardar a prova.", ...nada };
  const desfazer = async (mensagem: string) => {
    await supabase.from("concurso_provas").delete().eq("id", cp.id);
    return { ok: false, mensagem, ...nada };
  };

  let prontas = 0;
  const linhas = await Promise.all(
    questoes.map(async (q) => {
      const c = combinarGabarito(q.numero, preliminar?.respostas, definitivo?.respostas);
      const valida = c.resposta && (q.tipo === "certo_errado" ? ["C", "E"].includes(c.resposta) : q.alternativas.some((a) => a.letra === c.resposta));
      if (valida) prontas++;
      return {
        owner_user_id: usuario.id,
        concurso_prova_id: cp.id,
        origem: "oficial" as const,
        tipo: q.tipo,
        enunciado: q.enunciado,
        alternativas: q.tipo === "multipla_escolha" ? q.alternativas : null,
        disciplina_chave: chave(q.disciplina ?? ""),
        assunto_chave: chave(q.assunto ?? ""),
        numero_na_prova: q.numero,
        ano,
        gabarito: valida ? c.resposta : null,
        gabarito_status: valida || c.status === "anulada" ? c.status : ("desconhecido" as const),
        gabarito_observacao: c.observacao,
        content_hash: await sha256Hex(new TextEncoder().encode(`${cp.id}|${q.numero}|${q.enunciado}`)),
      };
    }),
  );
  const { data: salvas, error: eq } = await admin.from("questoes").insert(linhas).select("id, numero_na_prova");
  if (eq || !salvas) return desfazer("Não foi possível guardar as questões.");

  const porNumero = new Map(questoes.map((q) => [q.numero, q]));
  const classes = salvas.map((s) => {
    const q = porNumero.get(s.numero_na_prova!)!;
    const d = conteudo.find((x) => x.chave === chave(q.disciplina ?? ""));
    const a = d?.assuntos.find((x) => !x.parent_id && x.chave === chave(q.assunto ?? ""));
    if (d && a) return { questao_id: s.id, concurso_id: concursoId, disciplina_id: d.id, assunto_id: a.id, metodo: "ia", confianca: 0.8 };
    const c = classificarQuestao(`${q.enunciado} ${q.alternativas.map((x) => x.texto).join(" ")}`, q.disciplina, disciplinas, assuntos);
    return { questao_id: s.id, concurso_id: concursoId, disciplina_id: c.disciplinaId ?? d?.id ?? null, assunto_id: c.assuntoId, metodo: "regras", confianca: c.confianca };
  });
  const { error: ec } = await supabase.from("questao_assuntos").upsert(classes, { onConflict: "questao_id,concurso_id" });
  if (ec) return desfazer("Não foi possível organizar as questões.");

  // O PDF continua no site oficial (link na prova); aqui fica só o registro da leitura
  const arquivo = (tipo: string, url: string, hash: string, paginas: number, extra: object) => ({
    concurso_prova_id: cp.id, tipo, storage_path: "", nome_arquivo: nomeDoArquivo(url), sha256: hash, paginas, status_extracao: "concluida", ...extra,
  });
  const mapa = (g: Gabarito) => Object.fromEntries(g);
  await supabase.from("prova_arquivos").insert([
    arquivo("prova", prova.caderno, sha, leitura.paginas, {
      questoes_extraidas: questoes.length, gabarito: null,
      erro_extracao: incompletas ? `${incompletas} questão(ões) ficaram de fora por dependerem de imagem, texto ou símbolo que não dá para mostrar.` : null,
    }),
    ...(definitivo ? [arquivo("gabarito_definitivo", definitivo.url, definitivo.sha, definitivo.paginas, { gabarito: mapa(definitivo.respostas), questoes_extraidas: null, erro_extracao: null })] : []),
    ...(preliminar ? [arquivo("gabarito_preliminar", preliminar.url, preliminar.sha, preliminar.paginas, { gabarito: mapa(preliminar.respostas), questoes_extraidas: null, erro_extracao: null })] : []),
  ]);
  revalidatePath(`/concursos/${concursoId}`, "layout");

  const semGabarito = !definitivo && !preliminar;
  const partes = [semGabarito ? `${questoes.length} questões lidas, mas sem gabarito confiável: não entram nos simulados` : `${prontas} questões com gabarito`];
  if (incompletas) partes.push(`${incompletas} ${incompletas === 1 ? "ficou de fora por depender" : "ficaram de fora por dependerem"} de imagem ou de texto que não dá para mostrar`);
  return { ok: true, mensagem: `${partes.join("; ")}.`, prontas, semGabarito, conteudoDasProvas: aberto };
}

function nomeDoArquivo(url: string) {
  const bruto = new URL(url).pathname.split("/").pop() || "arquivo.pdf";
  try {
    return decodeURIComponent(bruto).slice(0, 150);
  } catch {
    return bruto.slice(0, 150);
  }
}
