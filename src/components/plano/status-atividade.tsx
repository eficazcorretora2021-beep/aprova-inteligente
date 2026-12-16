"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { marcarAtividade } from "@/lib/planejamento/acoes";

const OPCOES = [
  ["concluida", "Concluída"],
  ["adiada", "Adiar"],
  ["nao_realizada", "Não fiz"],
] as const;

export function StatusAtividade({ id, status, rotulo }: { id: string; status: string; rotulo: string }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const marcar = (s: string) =>
    iniciar(async () => {
      await marcarAtividade(id, s as "concluida");
      router.refresh();
    });
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={`Situação: ${rotulo}`}>
      {status !== "pendente" ? (
        <button type="button" disabled={pendente} onClick={() => marcar("pendente")} className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50">
          Desfazer
        </button>
      ) : (
        OPCOES.map(([s, r]) => (
          <button
            key={s}
            type="button"
            disabled={pendente}
            onClick={() => marcar(s)}
            className={`rounded-md px-2.5 py-1 text-xs font-medium disabled:opacity-60 ${s === "concluida" ? "bg-emerald-700 text-white hover:bg-emerald-800" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
          >
            {r}
          </button>
        ))
      )}
    </div>
  );
}
