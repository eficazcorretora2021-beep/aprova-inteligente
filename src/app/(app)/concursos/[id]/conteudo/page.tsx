import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/auth/sessao";
import type { Interpretacao } from "@/lib/edital/interpretar";
import { paraEditavel, type DisciplinaEditavel } from "@/lib/concursos/arvore";
import { EditorConteudo } from "@/components/concursos/editor-conteudo";
import { ConfirmarData } from "@/components/concursos/confirmar-data";
import { Aviso } from "@/components/formulario";

export const metadata: Metadata = { title: "Conteúdo programático | Aprova Inteligente" };

type DiscBanco = {
  nome: string;
  qtd_questoes_prevista: number | null;
  peso: number | null;
  assuntos: { id: string; nome: string; parent_id: string | null; ordem: number }[];
};

function bancoParaEditavel(lista: DiscBanco[]): DisciplinaEditavel[] {
  return lista.map((d) => {
    const raiz = d.assuntos.filter((a) => !a.parent_id).sort((a, b) => a.ordem - b.ordem);
    const linhas = raiz.flatMap((a) => [
      a.nome,
      ...d.assuntos.filter((s) => s.parent_id === a.id).sort((x, y) => x.ordem - y.ordem).map((s) => `- ${s.nome}`),
    ]);
    return { nome: d.nome, qtd: d.qtd_questoes_prevista?.toString() ?? "", peso: d.peso?.toString() ?? "", assuntos: linhas.join("\n") };
  });
}

export default async function PaginaConteudo({ params }: PageProps<"/concursos/[id]/conteudo">) {
  await exigirUsuario();
  const { id } = await params;
  const supabase = await criarClienteServidor();
  const { data: c } = await supabase.from("concursos").select("id, nome, data_prova, data_prova_confirmada, banca_nome").eq("id", id).maybeSingle();
  if (!c) notFound();

  const [{ data: salvas }, { data: edital }] = await Promise.all([
    supabase.from("disciplinas").select("nome, qtd_questoes_prevista, peso, assuntos(id, nome, parent_id, ordem)").eq("concurso_id", id).order("ordem"),
    supabase.from("editais").select("estrutura_extraida").eq("concurso_id", id).eq("status_extracao", "concluida").order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const leitura = edital?.estrutura_extraida as Interpretacao | null;
  const jaSalvo = Boolean(salvas?.length);
  const inicial = jaSalvo ? bancoParaEditavel(salvas as DiscBanco[]) : leitura ? paraEditavel(leitura.disciplinas) : [];

  return (
    <section className="flex flex-col gap-5">
      <div>
        <Link href={`/concursos/${id}`} className="text-sm text-indigo-700 underline">← {c.nome}</Link>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">Conferir edital</h1>
      </div>

      {leitura && (!jaSalvo || leitura.metodo === "ia") && (
        <div className="flex flex-col gap-2">
          {leitura.avisos.map((a) => <Aviso key={a} tipo="info">{a}</Aviso>)}
          {leitura.banca && !c.banca_nome && (
            <Aviso tipo="info">O edital menciona a banca {leitura.banca.nome} ({leitura.banca.mencoes} vezes). Confira e informe em &quot;Editar dados&quot;.</Aviso>
          )}
        </div>
      )}
      {!leitura && !jaSalvo && (
        <Aviso tipo="info">Nenhum edital lido para este concurso. Você pode enviar o PDF na página do concurso ou cadastrar as disciplinas aqui.</Aviso>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Data da prova</h2>
        <ConfirmarData
          concursoId={id}
          candidatos={leitura?.dataProva.candidatos ?? []}
          atual={c.data_prova}
          confirmada={c.data_prova_confirmada}
        />
      </div>

      <div>
        <h2 className="mb-2 text-lg font-semibold text-slate-900">Disciplinas e assuntos</h2>
        <EditorConteudo
          concursoId={id}
          inicial={inicial}
          doEdital={jaSalvo && leitura?.metodo === "ia" && leitura.disciplinas.length ? paraEditavel(leitura.disciplinas) : undefined}
        />
      </div>
    </section>
  );
}
