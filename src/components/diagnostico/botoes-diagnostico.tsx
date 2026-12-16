"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { concluirDiagnostico, iniciarQuestoesDiagnostico } from "@/lib/diagnostico/acoes";
import { Aviso } from "@/components/formulario";

export function BotaoAcao({ rotulo, tipo, id, secundario }: { rotulo: string; tipo: "iniciar" | "concluir"; id: string; secundario?: boolean }) {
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
            const r = tipo === "iniciar" ? await iniciarQuestoesDiagnostico(id) : await concluirDiagnostico(id);
            setMsg(r);
            router.refresh();
          })
        }
        className={`self-start rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-60 ${secundario ? "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50" : "bg-indigo-700 text-white hover:bg-indigo-800"}`}
      >
        {pendente ? "Aguarde…" : rotulo}
      </button>
      {msg && <Aviso tipo={msg.ok ? "sucesso" : "erro"}>{msg.mensagem}</Aviso>}
    </div>
  );
}
