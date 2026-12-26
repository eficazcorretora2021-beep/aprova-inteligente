import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/auth/sessao";
import { BuscaAutomatica } from "@/components/provas/busca-automatica";
import { FormularioProva } from "@/components/provas/formulario-prova";
import { AcoesProva } from "@/components/provas/acoes-prova";
import { Aviso } from "@/components/formulario";
import { META_PROVAS } from "@/lib/provas/relevancia";

export const metadata: Metadata = { title: "Provas anteriores | Aprova Inteligente" };

const ROTULO_ARQUIVO: Record<string, string> = { prova: "Caderno", gabarito_preliminar: "Gabarito preliminar", gabarito_definitivo: "Gabarito definitivo" };

// Baixar e organizar uma prova com IA (ação desta página) pode passar de 1 minuto
export const maxDuration = 300;

export default async function PaginaProvas({ params }: PageProps<"/concursos/[id]/provas">) {
  const usuario = await exigirUsuario();
  const { id } = await params;
  const supabase = await criarClienteServidor();
  const { data: c } = await supabase.from("concursos").select("id, nome, cargo, orgao, banca_nome").eq("id", id).maybeSingle();
  if (!c) notFound();

  const { data: provas } = await supabase
    .from("concurso_provas")
    .select("id, nome, ano, banca_nome, orgao, cargo, link, relevancia, status, origem, motivo, mesmo_cargo, mesmo_orgao, mesma_area, prova_arquivos(tipo, status_extracao, erro_extracao, questoes_extraidas)")
    .eq("concurso_id", id)
    .neq("status", "descartada")
    .order("relevancia", { ascending: false })
    .order("ano", { ascending: false, nullsFirst: false });
  const confirmadas = (provas ?? []).filter((p) => p.status === "confirmada");
  const candidatas = (provas ?? []).filter((p) => p.status === "candidata");

  return (
    <section className="flex flex-col gap-5">
      <div>
        <Link href={`/concursos/${id}`} className="text-sm text-indigo-700 underline">← {c.nome}</Link>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">Provas anteriores</h1>
        <p className="text-slate-600">
          Meta: até {META_PROVAS} provas relevantes. Prioridade: mesmo cargo e órgão, depois cargos equivalentes, depois mesma banca e área.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-2 text-lg font-semibold text-slate-900">Busca automática</h2>
        <p className="mb-3 text-sm text-slate-600">
          Achamos as provas deste concurso em todos os anos, nos sites das bancas, e já baixamos os cadernos e os gabaritos.
        </p>
        <BuscaAutomatica concurso={{ id: c.id, nome: c.orgao || c.nome, cargo: c.cargo }} />
      </div>

      {candidatas.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-white p-5">
          <h2 className="mb-1 text-lg font-semibold text-slate-900">Sugestões para conferir ({candidatas.length})</h2>
          <p className="mb-3 text-sm text-slate-600">Abra o link, confira se é a prova certa e complete os dados. Não é garantido que todos os links tenham prova e gabarito.</p>
          <ul className="flex flex-col gap-4">
            {candidatas.map((p) => (
              <li key={p.id} className="rounded-xl border border-slate-200 p-4">
                <p className="font-medium text-slate-900">{p.nome}</p>
                <p className="text-sm text-slate-600">{p.motivo}</p>
                {p.link && (
                  <a href={p.link} target="_blank" rel="noopener noreferrer" className="break-all text-sm text-indigo-700 underline">{p.link}</a>
                )}
                <div className="mt-3"><AcoesProva cpId={p.id} podeBaixar={false} candidata /></div>
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-medium text-indigo-700">Usar esta prova</summary>
                  <div className="mt-3">
                    <FormularioProva concursoId={id} userId={usuario.id} cpId={p.id} valores={{ ...p, banca_nome: p.banca_nome ?? c.banca_nome }} rotuloBotao="Confirmar prova" />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-900">Provas confirmadas ({confirmadas.length})</h2>
          {confirmadas.length > 0 && <Link href={`/concursos/${id}/analise`} className="text-sm font-medium text-indigo-700 underline">Ver análise de incidência</Link>}
        </div>
        {confirmadas.length === 0 && <Aviso tipo="info">Nenhuma prova confirmada ainda. Sem provas, a prioridade dos assuntos usará apenas o peso das disciplinas no edital.</Aviso>}
        {confirmadas.length > 0 && confirmadas.length < META_PROVAS && (
          <Aviso tipo="info">Você tem {confirmadas.length} de {META_PROVAS} provas. A análise funciona, mas com confiança menor.</Aviso>
        )}
        <ul className="mt-3 flex flex-col gap-3">
          {confirmadas.map((p) => {
            const arqs = p.prova_arquivos as { tipo: string; status_extracao: string; erro_extracao: string | null; questoes_extraidas: number | null }[];
            const caderno = arqs.find((a) => a.tipo === "prova" && a.status_extracao === "concluida");
            return (
              <li key={p.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium text-slate-900">{p.nome}</p>
                    <p className="text-sm text-slate-600">
                      {[p.ano, p.banca_nome, p.orgao, p.cargo].filter(Boolean).join(" · ")} · Relevância {p.relevancia}/5
                    </p>
                  </div>
                  {caderno && (
                    <Link href={`/concursos/${id}/provas/${p.id}`} className="text-sm font-medium text-indigo-700 underline">
                      {caderno.questoes_extraidas} questões
                    </Link>
                  )}
                </div>
                <ul className="mt-2 text-sm text-slate-700">
                  {arqs.map((a) => (
                    <li key={a.tipo}>
                      {ROTULO_ARQUIVO[a.tipo]}: {a.status_extracao === "concluida" ? "lido" : "não lido"}
                      {a.erro_extracao ? ` (${a.erro_extracao})` : ""}
                    </li>
                  ))}
                  {!arqs.some((a) => a.tipo !== "prova") && caderno && <li className="text-amber-700">Sem gabarito: as respostas ficam como desconhecidas.</li>}
                </ul>
                <div className="mt-3"><AcoesProva cpId={p.id} podeBaixar={Boolean(p.link) && !caderno} candidata={false} /></div>
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-medium text-indigo-700">Editar dados ou enviar arquivos</summary>
                  <div className="mt-3">
                    <FormularioProva concursoId={id} userId={usuario.id} cpId={p.id} valores={p} rotuloBotao="Salvar" />
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Adicionar prova pelo PDF</h2>
        <FormularioProva concursoId={id} userId={usuario.id} cpId={null} valores={{ banca_nome: c.banca_nome, orgao: c.orgao, cargo: c.cargo }} rotuloBotao="Adicionar prova" />
      </div>
    </section>
  );
}
