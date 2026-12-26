"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Aviso } from "@/components/formulario";
import { criarSimulado } from "@/lib/simulados/acoes";

/** Um toque: simulado só com questões das provas anteriores, sem nada criado por IA. */
export function SimuladoProvasReais({ concursoId }: { concursoId: string }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        disabled={pendente}
        onClick={() =>
          iniciar(async () => {
            setErro(null);
            const r = await criarSimulado({ concursoId, tipo: "completo", somenteOficiais: true });
            if (r.ok && r.simuladoId) router.push(`/concursos/${concursoId}/simulados/${r.simuladoId}`);
            else setErro(r.mensagem);
          })
        }
        className="self-start rounded-lg bg-indigo-700 px-4 py-2.5 font-semibold text-white hover:bg-indigo-800 disabled:opacity-60"
      >
        {pendente ? "Montando…" : "Fazer simulado com questões das provas"}
      </button>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
    </div>
  );
}
