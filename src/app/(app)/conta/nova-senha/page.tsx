import type { Metadata } from "next";
import { FormularioNovaSenha } from "../formularios";

export const metadata: Metadata = { title: "Nova senha | Aprova Inteligente" };

export default function PaginaNovaSenha() {
  return (
    <section className="flex max-w-md flex-col gap-4">
      <h1 className="text-2xl font-semibold text-slate-900">Criar nova senha</h1>
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <FormularioNovaSenha />
      </div>
    </section>
  );
}
