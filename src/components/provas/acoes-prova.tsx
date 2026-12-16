"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { baixarProvaDoLink, descartarProva, removerProva } from "@/lib/provas/acoes";
import { Aviso } from "@/components/formulario";

export function AcoesProva({ cpId, podeBaixar, candidata }: { cpId: string; podeBaixar: boolean; candidata: boolean }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; mensagem: string } | null>(null);
  const executar = (f: () => Promise<{ ok: boolean; mensagem: string }>) =>
    iniciar(async () => {
      const r = await f();
      setMsg(r);
      router.refresh();
    });
  const botao = "rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 hover:bg-slate-50 disabled:opacity-60";
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {podeBaixar && (
          <button type="button" disabled={pendente} className={botao} onClick={() => executar(() => baixarProvaDoLink(cpId))}>
            {pendente ? "Aguarde…" : "Baixar PDF do link e ler"}
          </button>
        )}
        {candidata ? (
          <button type="button" disabled={pendente} className={botao} onClick={() => executar(() => descartarProva(cpId))}>Descartar</button>
        ) : (
          <button type="button" disabled={pendente} className={`${botao} text-red-700`} onClick={() => executar(() => removerProva(cpId))}>Remover</button>
        )}
      </div>
      {msg && <Aviso tipo={msg.ok ? "sucesso" : "erro"}>{msg.mensagem}</Aviso>}
    </div>
  );
}
