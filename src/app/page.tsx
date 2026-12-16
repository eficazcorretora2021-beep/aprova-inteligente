import Link from "next/link";

export default async function Inicio({ searchParams }: PageProps<"/">) {
  const p = await searchParams;
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-6 px-4 py-12">
      {p.conta === "excluida" && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Sua conta e todos os seus dados foram excluídos.
        </div>
      )}
      <h1 className="text-3xl font-bold text-indigo-800 sm:text-4xl">Aprova Inteligente</h1>
      <p className="text-lg text-slate-700">
        Seu professor particular, estrategista e treinador para concursos públicos. Cadastre o concurso, envie o edital e
        receba um planejamento que se ajusta ao seu desempenho até o dia da prova.
      </p>
      <p className="text-sm text-slate-600">
        Cada pessoa usa a própria conta. Seus dados de estudo são isolados e ninguém mais tem acesso a eles.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link href="/cadastrar" className="rounded-lg bg-indigo-700 px-5 py-3 font-semibold text-white hover:bg-indigo-800">Criar conta grátis</Link>
        <Link href="/entrar" className="rounded-lg border border-slate-300 bg-white px-5 py-3 font-semibold text-slate-800 hover:bg-slate-50">Entrar</Link>
      </div>
      <footer className="mt-8 flex gap-4 text-sm text-slate-500">
        <Link href="/termos" className="underline">Termos de uso</Link>
        <Link href="/privacidade" className="underline">Política de privacidade</Link>
      </footer>
    </main>
  );
}
