"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { pesquisarProvas, type ResultadoPesquisa } from "@/lib/provas/acoes";
import { Aviso } from "@/components/formulario";

export function PesquisarProvas({ concursoId }: { concursoId: string }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [r, setR] = useState<ResultadoPesquisa | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        disabled={pendente}
        onClick={() =>
          iniciar(async () => {
            const res = await pesquisarProvas(concursoId);
            setR(res);
            router.refresh();
          })
        }
        className="self-start rounded-lg bg-indigo-700 px-4 py-2.5 font-semibold text-white hover:bg-indigo-800 disabled:opacity-60"
      >
        {pendente ? "Pesquisando…" : "Pesquisar provas anteriores"}
      </button>
      {r && <Aviso tipo={r.ok ? "sucesso" : r.configurado ? "erro" : "info"}>{r.mensagem}</Aviso>}
    </div>
  );
}
