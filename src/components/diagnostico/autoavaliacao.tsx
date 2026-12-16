"use client";

import { useActionState } from "react";
import { salvarAutoavaliacao } from "@/lib/diagnostico/acoes";
import { ROTULO_AUTOAVALIACAO } from "@/lib/desempenho/dominio";
import { Aviso } from "@/components/formulario";

export function Autoavaliacao({ concursoId, disciplinas, valores }: { concursoId: string; disciplinas: { id: string; nome: string }[]; valores: Record<string, string> }) {
  const [estado, acao, pendente] = useActionState(salvarAutoavaliacao.bind(null, concursoId), null);
  return (
    <form action={acao} className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">
        {disciplinas.map((d) => (
          <li key={d.id} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <label htmlFor={`nivel_${d.id}`} className="text-sm font-medium text-slate-800">{d.nome}</label>
            <select
              id={`nivel_${d.id}`}
              name={`nivel_${d.id}`}
              defaultValue={valores[d.id] ?? ""}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:w-56"
            >
              <option value="">Escolha…</option>
              {Object.entries(ROTULO_AUTOAVALIACAO).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
            </select>
          </li>
        ))}
      </ul>
      <button type="submit" disabled={pendente} className="self-start rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-60">
        {pendente ? "Salvando…" : "Salvar autoavaliação"}
      </button>
      {estado && <Aviso tipo={estado.ok ? "sucesso" : "erro"}>{estado.mensagem}</Aviso>}
    </form>
  );
}
