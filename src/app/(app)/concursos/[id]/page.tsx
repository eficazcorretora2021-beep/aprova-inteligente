import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/auth/sessao";
import { diasEntre, formatarData, hojeBrasil } from "@/lib/datas";
import { EnvioEdital } from "@/components/concursos/envio-edital";
import { Aviso } from "@/components/formulario";
import { DIAS } from "@/lib/concursos/validacao";

export const metadata: Metadata = { title: "Concurso | Aprova Inteligente" };

const STATUS: Record<string, string> = {
  pendente: "Aguardando leitura",
  processando: "Em leitura",
  concluida: "Lido",
  falhou: "Não foi possível ler",
  requer_ocr: "PDF escaneado (sem texto)",
};

export default async function PaginaConcurso({ params }: PageProps<"/concursos/[id]">) {
  const usuario = await exigirUsuario();
  const { id } = await params;
  const supabase = await criarClienteServidor();
  const { data: c } = await supabase.from("concursos").select("*").eq("id", id).maybeSingle();
  if (!c) notFound();

  const [{ data: editais }, { data: disciplinas }] = await Promise.all([
    supabase.from("editais").select("id, nome_arquivo, status_extracao, erro_extracao, paginas, created_at").eq("concurso_id", id).order("created_at", { ascending: false }),
    supabase.from("disciplinas").select("id, nome, qtd_questoes_prevista, assuntos(count)").eq("concurso_id", id).is("assuntos.parent_id", null).order("ordem"),
  ]);
  const ultimo = editais?.[0];
  const faltam = c.data_prova ? diasEntre(hojeBrasil(), c.data_prova) : null;
  const dias = DIAS.filter((d) => (c.dias_semana as number[]).includes(d.valor)).map((d) => d.rotulo).join(", ");

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{c.nome}</h1>
          <p className="text-slate-600">{[c.cargo, c.orgao, c.banca_nome && `Banca: ${c.banca_nome}`].filter(Boolean).join(" · ")}</p>
        </div>
        <Link href={`/concursos/${id}/editar`} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">Editar dados</Link>
      </div>

      <nav aria-label="Seções do concurso" className="flex flex-wrap gap-2">
        <Link href={`/concursos/${id}/conteudo`} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">Conteúdo programático</Link>
        <Link href={`/concursos/${id}/provas`} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">Provas anteriores</Link>
        <Link href={`/concursos/${id}/analise`} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">Análise de incidência</Link>
        <Link href={`/concursos/${id}/diagnostico`} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">Diagnóstico</Link>
        <Link href={`/concursos/${id}/reforco`} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">Reforço</Link>
        <Link href={`/concursos/${id}/simulados`} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">Simulados</Link>
        <Link href={`/concursos/${id}/relatorios`} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">Relatórios</Link>
        <Link href={`/concursos/${id}/plano`} className="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-800">Plano de estudos</Link>
      </nav>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-500">Data da prova</p>
          <p className="text-lg font-semibold">{c.data_prova ? formatarData(c.data_prova) : "Não definida"}</p>
          {c.data_prova && !c.data_prova_confirmada && <p className="text-xs text-amber-700">Aguardando sua confirmação</p>}
          {!c.data_prova && <p className="text-xs text-slate-500">Planejamento provisório</p>}
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-500">Dias restantes</p>
          <p className="text-lg font-semibold">{faltam === null ? "—" : faltam < 0 ? "Prova já realizada" : faltam}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-500">Disponibilidade</p>
          <p className="text-lg font-semibold">{Number(c.horas_por_dia)} h/dia</p>
          <p className="text-xs text-slate-500">{dias}</p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-1 text-lg font-semibold text-slate-900">Edital</h2>
        {ultimo ? (
          <div className="mb-4 flex flex-col gap-2 text-sm text-slate-700">
            <p>
              <strong>{ultimo.nome_arquivo}</strong>
              {ultimo.paginas ? ` · ${ultimo.paginas} página(s)` : ""} · {STATUS[ultimo.status_extracao]}
            </p>
            {ultimo.erro_extracao && <Aviso tipo="erro">{ultimo.erro_extracao}</Aviso>}
          </div>
        ) : (
          <p className="mb-4 text-sm text-slate-600">Envie o edital em PDF para o sistema organizar as disciplinas e encontrar a data da prova.</p>
        )}
        <EnvioEdital concursoId={id} userId={usuario.id} />
        {c.link_edital && (
          <p className="mt-3 text-sm">
            <a href={c.link_edital} target="_blank" rel="noopener noreferrer" className="text-indigo-700 underline">Abrir link oficial do edital</a>
          </p>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-900">Conteúdo programático</h2>
          <Link href={`/concursos/${id}/conteudo`} className="text-sm font-medium text-indigo-700 underline">
            {disciplinas?.length ? "Conferir e editar" : "Cadastrar disciplinas"}
          </Link>
        </div>
        {disciplinas?.length ? (
          <ul className="divide-y divide-slate-100">
            {disciplinas.map((d) => (
              <li key={d.id} className="flex justify-between py-2 text-sm">
                <span>{d.nome}</span>
                <span className="text-slate-500">
                  {(d.assuntos as unknown as { count: number }[])[0]?.count ?? 0} assunto(s)
                  {d.qtd_questoes_prevista ? ` · ${d.qtd_questoes_prevista} questões` : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-600">Nenhuma disciplina salva ainda.</p>
        )}
      </div>
    </section>
  );
}
