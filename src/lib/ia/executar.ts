import "server-only";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { sha256Hex } from "@/lib/edital/pdf";
import { obterProvedorIA, LIMITE_IA_DIA } from "./config";
import { IaIndisponivel } from "./tipos";
import { PROMPT_VERSAO } from "./prompts";
import { limiteCustoMes } from "@/lib/consumo/resumo";

export type ResultadoIA<T> =
  | { ok: true; dados: T; reaproveitado: boolean; modelo: string; chave: string }
  | { ok: false; motivo: "nao_configurada" | "limite" | "falha" | "invalida"; mensagem: string };

export const MENSAGEM_SEM_IA = "O professor com IA ainda não está configurado (falta a chave do serviço de IA).";

type Admin = ReturnType<typeof criarClienteAdmin>;

/** Mensagem de limite quando a pessoa já fez o máximo de pedidos novos à IA em 24 h (cache não conta). */
export async function limiteIA(admin: Admin, userId: string): Promise<string | null> {
  const desde = new Date(Date.now() - 86_400_000).toISOString();
  const mes = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [{ count }, { data: limite }, { data: custos }] = await Promise.all([
    admin.from("uso_ia").select("id", { count: "exact", head: true }).eq("user_id", userId)
      .not("operacao", "in", "(busca_web,busca_youtube)").eq("reaproveitado_cache", false).gte("created_at", desde),
    admin.from("limites_uso").select("max_chamadas_dia, max_custo_mes_usd").eq("user_id", userId).maybeSingle(),
    admin.from("uso_ia").select("custo_estimado_usd").eq("user_id", userId).gt("custo_estimado_usd", 0).gte("created_at", mes),
  ]);
  const max = Math.min(LIMITE_IA_DIA, limite?.max_chamadas_dia ?? Infinity);
  if ((count ?? 0) >= max) return `Você atingiu o limite de ${max} pedidos ao professor com IA nas últimas 24 horas. Tente amanhã.`;
  // Limite de custo em 30 dias (só pesa quando o provedor cobra; no plano gratuito o custo é zero)
  const custoMes = (custos ?? []).reduce((t, c) => t + Number(c.custo_estimado_usd ?? 0), 0);
  return limiteCustoMes(custoMes, limite ? Number(limite.max_custo_mes_usd) : null);
}

/**
 * Executa um pedido à IA com: cache por hash (não gera o mesmo conteúdo de novo),
 * limite diário por pessoa, registro de consumo e validação da resposta.
 * Sem laços automáticos: uma chamada por pedido (o provedor tenta no máximo 3 vezes).
 */
export async function executarIA<T>(p: {
  userId: string;
  operacao: string;
  /** Entrada normalizada que identifica o conteúdo (sem dados pessoais). */
  entrada: unknown;
  pedido: { sistema: string; usuario: string; schema: object; maxTokens?: number };
  validar: (dados: unknown) => T | null;
  validadeDias?: number;
  /** false quando o conteúdo deve sempre ser novo (ex.: mais questões). */
  usarCache?: boolean;
}): Promise<ResultadoIA<T>> {
  const provedor = obterProvedorIA();
  if (!provedor) return { ok: false, motivo: "nao_configurada", mensagem: MENSAGEM_SEM_IA };
  const admin = criarClienteAdmin();
  const chave = await sha256Hex(new TextEncoder().encode(JSON.stringify([p.operacao, provedor.modelo, PROMPT_VERSAO, p.entrada])));

  if (p.usarCache !== false) {
    const { data: cache } = await admin.from("cache_ia").select("resultado, expira_em, acessos").eq("chave", chave).maybeSingle();
    if (cache && (!cache.expira_em || cache.expira_em > new Date().toISOString())) {
      const dados = p.validar(cache.resultado);
      if (dados) {
        await admin.from("cache_ia").update({ acessos: (cache.acessos ?? 0) + 1 }).eq("chave", chave);
        await admin.from("uso_ia").insert({ user_id: p.userId, operacao: p.operacao, provedor: provedor.nome, modelo: provedor.modelo, reaproveitado_cache: true, custo_estimado_usd: 0 });
        return { ok: true, dados, reaproveitado: true, modelo: provedor.modelo, chave };
      }
    }
  }

  const lim = await limiteIA(admin, p.userId);
  if (lim) return { ok: false, motivo: "limite", mensagem: lim };

  const inicio = Date.now();
  try {
    const r = await provedor.gerarJSON(p.pedido);
    let bruto: unknown;
    try {
      bruto = JSON.parse(r.texto);
    } catch {
      bruto = null;
    }
    const dados = bruto === null ? null : p.validar(bruto);
    const custo =
      r.tokensEntrada !== null && r.tokensSaida !== null
        ? (r.tokensEntrada * provedor.custoPorMilhao.entrada + r.tokensSaida * provedor.custoPorMilhao.saida) / 1_000_000
        : null;
    await admin.from("uso_ia").insert({
      user_id: p.userId, operacao: p.operacao, provedor: provedor.nome, modelo: provedor.modelo,
      tokens_entrada: r.tokensEntrada, tokens_saida: r.tokensSaida, custo_estimado_usd: custo,
      duracao_ms: Date.now() - inicio, erro: dados ? null : "resposta_invalida",
    });
    if (!dados) return { ok: false, motivo: "invalida", mensagem: "A IA devolveu uma resposta fora do padrão. Tente novamente." };
    if (p.usarCache !== false) {
      // Limpeza do cache vencido (barata: índice em expira_em), feita só quando algo novo é gravado
      await admin.from("cache_ia").delete().lt("expira_em", new Date().toISOString());
      await admin.from("cache_ia").upsert({
        chave, operacao: p.operacao, modelo: provedor.modelo, resultado: dados as object,
        expira_em: p.validadeDias ? new Date(Date.now() + p.validadeDias * 86_400_000).toISOString() : null,
      });
    }
    return { ok: true, dados, reaproveitado: false, modelo: provedor.modelo, chave };
  } catch (e) {
    const msg = e instanceof IaIndisponivel ? e.message : "Falha inesperada no serviço de IA.";
    await admin.from("uso_ia").insert({ user_id: p.userId, operacao: p.operacao, provedor: provedor.nome, modelo: provedor.modelo, erro: msg.slice(0, 300), duracao_ms: Date.now() - inicio });
    return { ok: false, motivo: "falha", mensagem: `${msg} O restante do sistema continua funcionando.` };
  }
}
