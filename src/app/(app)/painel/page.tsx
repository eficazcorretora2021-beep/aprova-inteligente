import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { diasEntre, formatarData, hojeBrasil } from "@/lib/datas";

export const metadata: Metadata = { title: "Painel | Aprova Inteligente" };

export default async function PaginaPainel() {
  const usuario = await exigirUsuario();
  const supabase = await criarClienteServidor();
  const { data: concursos } = await supabase
    .from("concursos")
    .select("id, nome, cargo, banca_nome, data_prova, status")
    .order("created_at", { ascending: false });
  const hoje = hojeBrasil();

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-slate-900">Olá, {usuario.nome}!</h1>
        <Link href="/concursos/novo" className="rounded-lg bg-indigo-700 px-4 py-2.5 font-semibold text-white hover:bg-indigo-800">Cadastrar concurso</Link>
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold text-slate-900">O que preciso estudar hoje?</h2>
        <p className="mt-1 text-sm text-slate-600">O planejamento diário chega na Etapa 5 do desenvolvimento.</p>
      </div>
      <div>
        <h2 className="mb-2 text-lg font-semibold text-slate-900">Meus concursos</h2>
        {concursos?.length ? (
          <ul className="grid gap-3 sm:grid-cols-2">
            {concursos.map((c) => {
              const faltam = c.data_prova ? diasEntre(hoje, c.data_prova) : null;
              return (
                <li key={c.id}>
                  <Link href={`/concursos/${c.id}`} className="block rounded-2xl border border-slate-200 bg-white p-4 hover:border-indigo-300">
                    <p className="font-semibold text-slate-900">{c.nome}</p>
                    <p className="text-sm text-slate-600">{[c.cargo, c.banca_nome].filter(Boolean).join(" · ")}</p>
                    <p className="mt-2 text-sm text-slate-700">
                      {c.data_prova
                        ? `Prova em ${formatarData(c.data_prova)}${faltam !== null && faltam >= 0 ? ` · faltam ${faltam} dia(s)` : ""}`
                        : "Data da prova não definida"}
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-slate-600">
            Você ainda não cadastrou nenhum concurso. Comece por &quot;Cadastrar concurso&quot;.
          </p>
        )}
      </div>
    </section>
  );
}
