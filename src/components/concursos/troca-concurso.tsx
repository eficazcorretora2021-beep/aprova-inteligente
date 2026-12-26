"use client";

import { useEffect } from "react";
import Link from "next/link";
import { COOKIE_ULTIMO_CONCURSO } from "@/lib/concursos/continuar";

/** Mostra em qual concurso a pessoa está e permite ir para outro. Também lembra o último aberto. */
export function TrocaConcurso({ atual, outros }: { atual: { id: string; nome: string }; outros: { id: string; nome: string }[] }) {
  useEffect(() => {
    document.cookie = `${COOKIE_ULTIMO_CONCURSO}=${atual.id}; path=/; max-age=31536000; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
  }, [atual.id]);

  return (
    <div className="mb-3 flex flex-wrap items-start justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm">
      <p className="min-w-0 break-words py-1 text-slate-800">
        Você está em: <strong>{atual.nome}</strong>
      </p>
      <details className="min-w-0">
        <summary className="cursor-pointer rounded-md py-1 font-medium text-indigo-700">Trocar de concurso</summary>
        <ul className="flex flex-col gap-1 pb-1 pt-1">
          {outros.map((c) => (
            <li key={c.id}>
              <Link href={`/concursos/${c.id}`} className="block break-words rounded-lg border border-slate-300 bg-white px-3 py-2 font-medium text-slate-900 hover:bg-slate-50">{c.nome}</Link>
            </li>
          ))}
          <li><Link href="/concursos/novo" className="block px-3 py-1.5 font-medium text-indigo-700 underline">+ Cadastrar outro concurso</Link></li>
          <li><Link href="/concursos" className="block px-3 py-1.5 font-medium text-indigo-700 underline">Ver todos os meus concursos</Link></li>
        </ul>
      </details>
    </div>
  );
}
