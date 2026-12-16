"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Seções do concurso, na ordem do ciclo de estudo. Fica fixa no topo de todas as telas do concurso. */
const SECOES: [string, string][] = [
  ["", "Visão geral"],
  ["/plano", "Plano de estudos"],
  ["/simulados", "Simulados"],
  ["/relatorios", "Relatórios"],
  ["/reforco", "Reforço"],
  ["/diagnostico", "Diagnóstico"],
  ["/provas", "Provas anteriores"],
  ["/analise", "Análise de incidência"],
  ["/conteudo", "Conteúdo programático"],
];

export function NavegacaoConcurso({ concursoId }: { concursoId: string }) {
  const caminho = usePathname();
  const base = `/concursos/${concursoId}`;
  const ativa = (s: string) => (s === "" ? caminho === base || caminho === `${base}/editar` : caminho.startsWith(`${base}${s}`) || (s === "/plano" && caminho.startsWith(`${base}/atividades`)));
  return (
    <nav aria-label="Seções do concurso" className="-mx-4 mb-5 overflow-x-auto px-4">
      <ul className="flex w-max gap-1.5 pb-1">
        {SECOES.map(([s, nome]) => (
          <li key={nome}>
            <Link
              href={`${base}${s}`}
              aria-current={ativa(s) ? "page" : undefined}
              className={`block whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${
                ativa(s) ? "bg-indigo-700 text-white" : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
              }`}
            >
              {nome}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
