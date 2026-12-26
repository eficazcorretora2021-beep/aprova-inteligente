import Link from "next/link";
import { exigirUsuario } from "@/lib/auth/sessao";
import { sair } from "@/lib/auth/acoes";

export default async function LayoutApp({ children }: { children: React.ReactNode }) {
  const usuario = await exigirUsuario();
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-slate-200 bg-white">
        <nav className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3">
          <Link href="/painel" className="font-bold text-indigo-800">Aprova Inteligente</Link>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-slate-600 sm:inline">{usuario.nome}</span>
            <Link href="/concursos" className="font-medium text-indigo-700 underline">Meus concursos</Link>
            <Link href="/conta" className="text-indigo-700 underline">Minha conta</Link>
            <form action={sair}>
              <button className="rounded-md border border-slate-300 px-3 py-1.5 text-slate-700 hover:bg-slate-50">Sair</button>
            </form>
          </div>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
    </div>
  );
}
