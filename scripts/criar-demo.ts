/**
 * Cria (ou recria) a conta de DEMONSTRAÇÃO com dados fictícios.
 *
 * Uso:
 *   DEMO_SENHA='uma-senha-forte' npm run demo
 *
 * - Lê NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY e SUPABASE_SECRET_KEY do .env.local
 *   (ou do ambiente). A senha vem de DEMO_SENHA e nunca fica no código.
 * - Apaga a conta de demonstração anterior (só ela) e cria de novo.
 * - Tudo é fictício: concurso "Cidade Exemplo", questões de Matemática geradas por código
 *   (contas simples com gabarito calculado), identificadas como questões de demonstração,
 *   nunca como questões oficiais.
 * - Não chama IA, YouTube nem pesquisa externa.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHash, randomInt } from "node:crypto";
import { gerarPlano, somarDias, type AssuntoPlano } from "@/lib/planejamento/gerar";
import { hojeBrasil } from "@/lib/datas";
import { recalcularDesempenho } from "@/lib/desempenho/recalcular";

export const EMAIL_DEMO = process.env.DEMO_EMAIL ?? "demo@aprova-inteligente.test";
const MODELO_DEMO = "demonstracao (gerada por codigo, sem IA)";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const PUB = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SEC = process.env.SUPABASE_SECRET_KEY;
const SENHA = process.env.DEMO_SENHA;

function falhar(msg: string): never {
  console.error(`Erro: ${msg}`);
  process.exit(1);
}

type Questao = { enunciado: string; alternativas: { letra: string; texto: string }[]; gabarito: string };

const brl = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

/** Monta 5 alternativas com a correta em posição sorteada e distratores diferentes entre si. */
function alternativas(correta: number, distratores: number[], fmt: (n: number) => string): Questao["alternativas"] {
  const valores = [...new Set([correta, ...distratores.filter((d) => d !== correta && d > 0)])];
  for (let k = 2; valores.length < 5; k++) if (!valores.includes(correta * k)) valores.push(correta * k);
  const opcoes = valores.slice(0, 5).sort(() => randomInt(3) - 1);
  return opcoes.map((v, i) => ({ letra: "ABCDE"[i], texto: fmt(v) }));
}

function questaoNumerica(enunciado: string, correta: number, distratores: number[], fmt = brl): Questao {
  const alts = alternativas(correta, distratores, fmt);
  return { enunciado, alternativas: alts, gabarito: alts.find((a) => a.texto === fmt(correta))!.letra };
}

/** Questões fictícias de Matemática com gabarito calculado (corretas por construção). */
const GERADORES: Record<string, () => Questao> = {
  porcentagem: () => {
    const p = [5, 10, 15, 20, 25, 30, 40][randomInt(7)];
    const v = 20 * (2 + randomInt(30));
    return questaoNumerica(`[DEMONSTRAÇÃO] Um produto custa R$ ${brl(v)} e recebe desconto de ${p}%. Qual é o valor do desconto, em reais?`, (v * p) / 100, [(v * p) / 10, v - (v * p) / 100, p, (v * (p + 5)) / 100]);
  },
  "regra de tres simples e composta": () => {
    const a = 2 + randomInt(6);
    const preco = 3 + randomInt(10);
    const b = a + 1 + randomInt(8);
    return questaoNumerica(`[DEMONSTRAÇÃO] Se ${a} cadernos custam R$ ${brl(a * preco)}, quanto custam ${b} cadernos iguais, em reais?`, b * preco, [a * preco + b, b * preco + preco, (b - a) * preco, b * (preco - 1)]);
  },
  "fracoes e numeros decimais": () => {
    const d = [2, 4, 5, 8, 10][randomInt(5)];
    const n = 1 + randomInt(d - 1);
    const total = d * (3 + randomInt(20));
    return questaoNumerica(`[DEMONSTRAÇÃO] Quanto é ${n}/${d} de ${total}?`, (total * n) / d, [total / d, (total * d) / n, total - (total * n) / d, n * d]);
  },
};

const ESTRUTURA: [string, string, number, number, string[]][] = [
  ["Língua Portuguesa", "lingua portuguesa", 2, 15, ["Compreensão e interpretação de textos", "Emprego do sinal indicativo de crase", "Concordância verbal e nominal", "Pontuação"]],
  ["Matemática", "matematica", 1, 10, ["Porcentagem", "Regra de três simples e composta", "Frações e números decimais"]],
  ["Noções de Informática", "nocoes de informatica", 1, 5, ["Segurança da informação: vírus, backup e senhas", "Editores de texto e planilhas"]],
];

const chave = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();

async function main() {
  if (!URL || !PUB || !SEC) falhar("faltam NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ou SUPABASE_SECRET_KEY.");
  if (!SENHA || SENHA.length < 10) falhar("defina DEMO_SENHA com pelo menos 10 caracteres.");
  const opcoes = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(URL, SEC, opcoes);

  // 1) Recria somente a conta de demonstração
  for (let pagina = 1; ; pagina++) {
    const { data } = await admin.auth.admin.listUsers({ page: pagina, perPage: 200 });
    const existente = data.users.find((u) => u.email === EMAIL_DEMO);
    if (existente) {
      await admin.auth.admin.deleteUser(existente.id);
      console.log("Conta de demonstração anterior apagada.");
      break;
    }
    if (data.users.length < 200) break;
  }
  const { data: criado, error: e1 } = await admin.auth.admin.createUser({ email: EMAIL_DEMO, password: SENHA, email_confirm: true, user_metadata: { nome: "Candidata Demonstração" } });
  if (e1) falhar(`não foi possível criar a conta (${e1.message}).`);
  const userId = criado.user.id;

  // A partir daqui, tudo é gravado com a sessão da própria conta (RLS), como no uso normal
  const u: SupabaseClient = createClient(URL, PUB, opcoes);
  const { error: e2 } = await u.auth.signInWithPassword({ email: EMAIL_DEMO, password: SENHA });
  if (e2) falhar(`não foi possível entrar na conta de demonstração (${e2.message}).`);

  const hoje = hojeBrasil();
  const inicio = somarDias(hoje, -14);
  const { data: concurso, error: e3 } = await u
    .from("concursos")
    .insert({
      nome: "Prefeitura de Cidade Exemplo (DEMONSTRAÇÃO)", orgao: "Prefeitura de Cidade Exemplo (fictícia)", cargo: "Assistente Administrativo",
      banca_nome: "Banca Exemplo (fictícia)", estado: "SP", data_prova: somarDias(hoje, 75), data_inicio: inicio,
      horas_por_dia: 2, dias_semana: [1, 2, 3, 4, 5, 6], nivel_inicial: "basico",
    })
    .select("id")
    .single();
  if (e3) falhar(`concurso: ${e3.message}`);

  const assuntos: AssuntoPlano[] = [];
  const porChave = new Map<string, string>();
  for (const [i, [nome, ch, peso, qtd, lista]] of ESTRUTURA.entries()) {
    const { data: d, error } = await u.from("disciplinas").insert({ concurso_id: concurso.id, nome, chave: ch, peso, qtd_questoes_prevista: qtd, ordem: i }).select("id").single();
    if (error) falhar(`disciplina: ${error.message}`);
    const { data: as, error: e4 } = await u.from("assuntos").insert(lista.map((a, j) => ({ disciplina_id: d.id, nome: a, chave: chave(a), ordem: j }))).select("id, nome, chave");
    if (e4) falhar(`assuntos: ${e4.message}`);
    for (const a of as) {
      porChave.set(a.chave, a.id);
      assuntos.push({ id: a.id, nome: a.nome, disciplinaId: d.id, disciplinaNome: nome, prioridade: Math.round((peso * qtd) / 30 * 100) / 100, dominio: 0.4 });
    }
  }

  // 2) Plano começando há 14 dias (mesmo algoritmo e mesma gravação do sistema)
  const plano = gerarPlano({ hoje: inicio, dataInicio: inicio, dataProva: somarDias(hoje, 75), horasPorDia: 2, diasSemana: [1, 2, 3, 4, 5, 6], assuntos });
  const { error: e5 } = await u.rpc("criar_plano", {
    p_concurso: concurso.id,
    p_parametros: { gerado_em: inicio, data_prova: somarDias(hoje, 75), data_inicio: plano.inicio, fim: plano.fim, provisorio: plano.provisorio, horas_por_dia: 2, dias_semana: [1, 2, 3, 4, 5, 6], dias_restantes: plano.diasRestantes, fase_inicial: plano.faseInicial, fonte_prioridade: "peso_edital", resumo: plano.resumo, cobertura: plano.cobertura, sugestoes: plano.sugestoes, demonstracao: true },
    p_avisos: plano.avisos,
    p_motivo: "Conta de demonstração",
    p_atividades: plano.atividades,
  });
  if (e5) falhar(`plano: ${e5.message}`);

  // 3) Histórico fictício: baterias de Matemática feitas nos dias passados
  const { data: passadas } = await u.from("atividades").select("id, assunto_id, data, tipo").lt("data", hoje).in("tipo", ["estudo", "recuperacao"]).order("data");
  const idsMat = new Set(Object.keys(GERADORES).map((k) => porChave.get(k)));
  const chavePorId = new Map([...porChave].map(([k, v]) => [v, k]));
  // Desempenho fictício por assunto (probabilidade de acerto): um assunto fraco para mostrar o reforço
  const chanceAcerto: Record<string, number> = { porcentagem: 0.3, "regra de tres simples e composta": 0.7, "fracoes e numeros decimais": 0.85 };
  const tocados: string[] = [];
  const usados = new Set<string>();
  for (const a of passadas ?? []) {
    const ch = chavePorId.get(a.assunto_id);
    if (!idsMat.has(a.assunto_id) || !ch) {
      // Atividades de outras disciplinas: algumas concluídas, uma adiada (sem penalidade)
      await u.from("atividades").update({ status: Math.random() < 0.7 ? "concluida" : "adiada", concluida_em: `${a.data}T22:00:00Z` }).eq("id", a.id);
      continue;
    }
    const qs: Questao[] = [];
    while (qs.length < 10) {
      const q = GERADORES[ch]();
      if (usados.has(q.enunciado)) continue; // nunca a mesma questão duas vezes
      usados.add(q.enunciado);
      qs.push(q);
    }
    const { data: gravadas, error: e6 } = await u
      .from("questoes")
      .insert(qs.map((q) => ({
        owner_user_id: userId, origem: "inedita_ia", modelo_ia: MODELO_DEMO, prompt_versao: "demo-1", disciplina_chave: "matematica", assunto_chave: ch,
        tipo: "multipla_escolha", enunciado: q.enunciado, alternativas: q.alternativas, gabarito: q.gabarito, gabarito_status: "definitivo",
        comentario: "Questão fictícia da conta de demonstração, gerada por código com gabarito calculado. Não é questão de prova oficial.",
        dificuldade: 2, content_hash: createHash("sha256").update(q.enunciado + JSON.stringify(q.alternativas)).digest("hex"),
      })))
      .select("id, gabarito, alternativas");
    if (e6) falhar(`questões: ${e6.message}`);
    await u.from("bateria_questoes").insert(gravadas.map((q, i) => ({ atividade_id: a.id, questao_id: q.id, ordem: i + 1 })));
    await u.from("respostas").insert(gravadas.map((q, i) => {
      const certa = Math.random() < chanceAcerto[ch];
      const errada = (q.alternativas as { letra: string }[]).find((x) => x.letra !== q.gabarito)!.letra;
      return { questao_id: q.id, assunto_id: a.assunto_id, atividade_id: a.id, resposta: certa ? q.gabarito : errada, correta: certa, tempo_segundos: 60 + randomInt(120), respondida_em: `${a.data}T${String(20 + Math.floor(i / 6)).padStart(2, "0")}:${String((i * 7) % 60).padStart(2, "0")}:00Z` };
    }));
    await u.from("atividades").update({ status: "concluida", concluida_em: `${a.data}T22:30:00Z` }).eq("id", a.id);
    tocados.push(a.assunto_id);
  }
  await recalcularDesempenho(u, tocados);
  // Revisões passadas: quase todas feitas; as 2 mais recentes ficam atrasadas para mostrar o aviso
  const { data: revs } = await u.from("atividades").select("id, data").lt("data", hoje).eq("tipo", "revisao").order("data");
  for (const r of (revs ?? []).slice(0, -2)) await u.from("atividades").update({ status: "concluida", concluida_em: `${r.data}T21:00:00Z` }).eq("id", r.id);
  await u.from("registro_operacoes").insert({ acao: "conta_demonstracao_criada" });

  const { count } = await u.from("respostas").select("id", { count: "exact", head: true });
  console.log(`Conta de demonstração pronta: ${EMAIL_DEMO} (senha: a de DEMO_SENHA).`);
  console.log(`Concurso fictício com ${assuntos.length} assuntos, plano gerado e ${count ?? 0} respostas de exemplo.`);
  await u.auth.signOut();
}

main().catch((e) => falhar(e instanceof Error ? e.message : String(e)));
