"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { calcularAnalise } from "@/lib/provas/acoes";
import { Aviso } from "@/components/formulario";

export function BotaoAnalise({ concursoId, jaExiste }: { concursoId: string; jaExiste: boolean }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; mensagem: string } | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        disabled={pendente}
        onClick={() =>
          iniciar(async () => {
            const r = await calcularAnalise(concursoId);
            setMsg(r);
            router.refresh();
          })
        }
        className="self-start rounded-md bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800 disabled:opacity-60"
      >
        {pendente ? "Calculando…" : jaExiste ? "Recalcular análise" : "Calcular análise"}
      </button>
      {msg && <Aviso tipo={msg.ok ? "sucesso" : "erro"}>{msg.mensagem}</Aviso>}
    </div>
  );
}
