"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { gerarPlanoDeEstudos } from "@/lib/planejamento/acoes";
import { Aviso } from "@/components/formulario";

export function BotaoPlano({ concursoId, existe }: { concursoId: string; existe: boolean }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [motivo, setMotivo] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; mensagem: string } | null>(null);
  return (
    <div className="flex flex-col gap-2">
      {existe && (
        <label className="flex flex-col gap-1 text-sm text-slate-700">
          Motivo do novo cálculo (opcional)
          <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} placeholder="Ex.: mudei a data da prova" className="rounded-lg border border-slate-300 px-3 py-2 sm:max-w-md" />
        </label>
      )}
      <button
        type="button"
        disabled={pendente}
        onClick={() =>
          iniciar(async () => {
            const r = await gerarPlanoDeEstudos(concursoId, motivo);
            setMsg(r);
            if (r.ok) setMotivo("");
            router.refresh();
          })
        }
        className="self-start rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-60"
      >
        {pendente ? "Calculando…" : existe ? "Recalcular plano" : "Gerar plano de estudos"}
      </button>
      {msg && <Aviso tipo={msg.ok ? "sucesso" : "erro"}>{msg.mensagem}</Aviso>}
    </div>
  );
}
