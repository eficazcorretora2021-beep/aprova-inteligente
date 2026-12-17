import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { LIMITE_IA_DIA } from "@/lib/ia/config";
import { LIMITE_YOUTUBE_DIA } from "@/lib/youtube/config";
import { LIMITE_BUSCAS_DIA } from "@/lib/busca/config";
import { resumirConsumo, ROTULO_OPERACAO, type GrupoConsumo, type LinhaUso } from "@/lib/consumo/resumo";

export const metadata: Metadata = { title: "Consumo de IA | Aprova Inteligente" };

const horasAtras = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const numero = (n: number) => n.toLocaleString("pt-BR");
const custo = (c: number | null) => (c === null ? "não informado pelo provedor" : `US$ ${c.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`);

function Tabela({ titulo, grupos, rotulo }: { titulo: string; grupos: GrupoConsumo[]; rotulo: (k: string) => string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6">
      <h2 className="text-lg font-semibold text-slate-900">{titulo}</h2>
      {grupos.length === 0 ? (
        <p className="mt-2 text-sm text-slate-600">Nenhum uso registrado nos últimos 30 dias.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-slate-600">
              <tr>
                <th scope="col" className="py-2 pr-3 font-medium">Item</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Pedidos</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Novos</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Reaproveitados</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Erros</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Tokens (entrada / saída)</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Tempo médio</th>
                <th scope="col" className="py-2 font-medium">Custo estimado</th>
              </tr>
            </thead>
            <tbody className="text-slate-800">
              {grupos.map((g) => (
                <tr key={g.chave} className="border-t border-slate-100">
                  <th scope="row" className="py-2 pr-3 font-normal">{rotulo(g.chave)}</th>
                  <td className="py-2 pr-3 text-right">{numero(g.chamadas)}</td>
                  <td className="py-2 pr-3 text-right">{numero(g.novas)}</td>
                  <td className="py-2 pr-3 text-right">{numero(g.reaproveitadas)}</td>
                  <td className="py-2 pr-3 text-right">{numero(g.erros)}</td>
                  <td className="py-2 pr-3 text-right">{numero(g.tokensEntrada)} / {numero(g.tokensSaida)}</td>
                  <td className="py-2 pr-3 text-right">{g.duracaoMediaMs === null ? "—" : `${(g.duracaoMediaMs / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s`}</td>
                  <td className="py-2">{custo(g.custoUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default async function PaginaConsumo() {
  const usuario = await exigirUsuario();
  const supabase = await criarClienteServidor();
  const desde30 = horasAtras(30 * 24);
  const desde24 = horasAtras(24);

  // Só os registros da própria pessoa (RLS); o registro guarda contagem, custo e duração, nunca o conteúdo.
  const linhas: (LinhaUso & { created_at: string })[] = [];
  for (let de = 0; ; de += 1000) {
    const { data } = await supabase
      .from("uso_ia")
      .select("operacao, provedor, modelo, tokens_entrada, tokens_saida, custo_estimado_usd, reaproveitado_cache, duracao_ms, erro, created_at")
      .eq("user_id", usuario.id)
      .gte("created_at", desde30)
      .order("created_at", { ascending: false })
      .range(de, de + 999);
    linhas.push(...((data ?? []) as (LinhaUso & { created_at: string })[]));
    if (!data || data.length < 1000) break;
  }
  const { data: limite } = await supabase.from("limites_uso").select("max_chamadas_dia, max_custo_mes_usd").eq("user_id", usuario.id).maybeSingle();

  const resumo = resumirConsumo(linhas);
  const hoje = linhas.filter((l) => l.created_at >= desde24);
  const iaHoje = hoje.filter((l) => !["busca_web", "busca_youtube"].includes(l.operacao) && !l.reaproveitado_cache).length;
  const ytHoje = hoje.filter((l) => l.operacao === "busca_youtube" && !l.reaproveitado_cache).length;
  const buscaHoje = hoje.filter((l) => l.operacao === "busca_web").length;
  const maxIA = Math.min(LIMITE_IA_DIA, limite?.max_chamadas_dia ?? Infinity);
  const maxCusto = limite ? Number(limite.max_custo_mes_usd) : null;

  const limites = [
    { nome: "Pedidos novos ao professor com IA", usado: iaHoje, max: maxIA },
    { nome: "Pesquisas novas no YouTube", usado: ytHoje, max: LIMITE_YOUTUBE_DIA },
    { nome: "Pesquisas de provas na internet", usado: buscaHoje, max: LIMITE_BUSCAS_DIA },
  ];

  return (
    <section className="flex max-w-4xl flex-col gap-6">
      <div>
        <Link href="/conta" className="text-sm text-indigo-700 underline">← Minha conta</Link>
        <h1 className="mt-2 text-2xl font-semibold text-slate-900">Consumo de IA e serviços externos</h1>
        <p className="mt-1 text-sm text-slate-600">
          Últimos 30 dias. Conteúdo reaproveitado não gera chamada nova. O custo só aparece quando o provedor informa os tokens;
          no plano gratuito ele é zero.
        </p>
      </div>

      <div role="group" className="grid gap-3 sm:grid-cols-4" aria-label="Resumo do consumo">
        <div className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-sm text-slate-600">Pedidos</p><p className="text-2xl font-semibold text-slate-900">{numero(resumo.total.chamadas)}</p></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-sm text-slate-600">Reaproveitados</p><p className="text-2xl font-semibold text-slate-900">{resumo.reaproveitamento === null ? "—" : `${resumo.reaproveitamento.toLocaleString("pt-BR")}%`}</p></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-sm text-slate-600">Erros</p><p className="text-2xl font-semibold text-slate-900">{numero(resumo.total.erros)}</p></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-sm text-slate-600">Custo estimado</p><p className="text-base font-semibold text-slate-900">{custo(resumo.total.custoUsd)}</p></div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-slate-900">Limites das últimas 24 horas</h2>
        <ul className="mt-3 flex flex-col gap-3">
          {limites.map((l) => (
            <li key={l.nome}>
              <div className="flex justify-between text-sm text-slate-800"><span>{l.nome}</span><span>{numero(l.usado)} de {numero(l.max)}</span></div>
              <div className="mt-1 h-2 rounded-full bg-slate-100" role="progressbar" aria-label={l.nome} aria-valuemin={0} aria-valuemax={l.max} aria-valuenow={l.usado}>
                <div className="h-2 rounded-full bg-indigo-600" style={{ width: `${Math.min(100, l.max ? (l.usado / l.max) * 100 : 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-slate-600">
          Limite de custo em 30 dias: {maxCusto === null ? "padrão do sistema" : `US$ ${maxCusto.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`}.
          Quando um limite é atingido, os pedidos novos ficam bloqueados até o período virar; o que já foi gerado continua disponível.
        </p>
      </div>

      <Tabela titulo="Por tipo de operação" grupos={resumo.porOperacao} rotulo={(k) => ROTULO_OPERACAO[k] ?? k} />
      <Tabela titulo="Por modelo" grupos={resumo.porModelo} rotulo={(k) => k} />
    </section>
  );
}
