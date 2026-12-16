import type { Metadata } from "next";
import { exigirUsuario } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Painel | Aprova Inteligente" };

export default async function PaginaPainel() {
  const usuario = await exigirUsuario();
  const supabase = await criarClienteServidor();
  const { count } = await supabase.from("concursos").select("id", { count: "exact", head: true });

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold text-slate-900">Olá, {usuario.nome}!</h1>
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-slate-900">O que preciso estudar hoje?</h2>
        <p className="mt-2 text-slate-600">
          {count
            ? `Você tem ${count} concurso(s) cadastrado(s).`
            : "Você ainda não cadastrou nenhum concurso."}{" "}
          O cadastro de concursos e do edital chega na próxima etapa do desenvolvimento.
        </p>
      </div>
    </section>
  );
}
