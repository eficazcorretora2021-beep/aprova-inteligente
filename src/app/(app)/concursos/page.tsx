import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { hojeBrasil } from "@/lib/datas";
import { carregarResumos, ultimoConcursoAberto } from "@/lib/concursos/resumo";
import { ListaConcursos } from "@/components/concursos/lista-concursos";

export const metadata: Metadata = { title: "Meus concursos | Aprova Inteligente" };

export default async function PaginaConcursos() {
  await exigirUsuario();
  const supabase = await criarClienteServidor();
  const hoje = hojeBrasil();
  const { data: concursos } = await supabase.from("concursos").select("id, nome, cargo, banca_nome, data_prova").order("created_at", { ascending: false });
  const [resumos, ultimoId] = await Promise.all([carregarResumos(supabase, concursos ?? [], hoje), ultimoConcursoAberto()]);

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-slate-900">Meus concursos</h1>
        <Link href="/concursos/novo" className="rounded-lg bg-indigo-700 px-4 py-2.5 font-semibold text-white hover:bg-indigo-800">Cadastrar concurso</Link>
      </div>
      <p className="text-slate-600">
        Você pode estudar para vários concursos ao mesmo tempo. Cada um guarda o próprio edital, as provas, os simulados e o plano. Trocar de um para o outro não apaga nada.
      </p>
      {resumos.length ? (
        <ListaConcursos concursos={resumos} hoje={hoje} ultimoId={ultimoId} />
      ) : (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-slate-700">Você ainda não cadastrou nenhum concurso.</p>
      )}
    </section>
  );
}
