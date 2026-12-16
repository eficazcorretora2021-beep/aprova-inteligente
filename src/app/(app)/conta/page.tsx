import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/sessao";
import { FormularioExcluirConta } from "./formularios";

export const metadata: Metadata = { title: "Minha conta | Aprova Inteligente" };

export default async function PaginaConta() {
  const usuario = await exigirUsuario();
  return (
    <section className="flex max-w-xl flex-col gap-6">
      <h1 className="text-2xl font-semibold text-slate-900">Minha conta</h1>
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <p className="text-slate-700"><strong>Nome:</strong> {usuario.nome}</p>
        <p className="text-slate-700"><strong>E-mail:</strong> {usuario.email}</p>
        <Link href="/conta/nova-senha" className="mt-4 inline-block text-indigo-700 underline">Trocar senha</Link>
      </div>
      <div className="rounded-2xl border border-red-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-red-800">Excluir conta</h2>
        <p className="mb-4 mt-2 text-sm text-slate-600">
          Apaga definitivamente sua conta, concursos, editais, respostas, planejamentos e todo o histórico. Não é possível desfazer.
        </p>
        <FormularioExcluirConta />
      </div>
    </section>
  );
}
