"use client";

import { useState, useTransition } from "react";
import { Aviso } from "@/components/formulario";
import { explicarErro } from "@/lib/questoes/acoes";
import { ROTULO_TIPO_ERRO, type ExplicacaoErro } from "@/lib/ia/prompts";

/** Professor: explica o erro de uma resposta (a pedido, para economizar o limite gratuito). */
export function ProfessorErro({ respostaId }: { respostaId: string }) {
  const [pendente, iniciar] = useTransition();
  const [exp, setExp] = useState<ExplicacaoErro | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  if (exp)
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-violet-200 bg-violet-50/50 p-3 text-sm text-slate-800" aria-label="Explicação do professor">
        <p className="text-xs font-semibold uppercase tracking-wide text-violet-800">Professor · Tipo de erro: {ROTULO_TIPO_ERRO[exp.tipo_erro]}</p>
        <p>{exp.explicacao_simples}</p>
        <p><strong>Exemplo:</strong> {exp.exemplo}</p>
        {exp.passo_a_passo.length > 0 && (
          <div>
            <p className="font-medium">Passo a passo</p>
            <ol className="list-decimal pl-5">{exp.passo_a_passo.map((p, i) => <li key={i}>{p}</li>)}</ol>
          </div>
        )}
        <p><strong>Por que a sua resposta está errada:</strong> {exp.por_que_errada}</p>
        <p><strong>Por que o gabarito está certo:</strong> {exp.por_que_correta}</p>
        <p className="text-xs text-slate-500">Explicação gerada por IA. Pode conter erro; confira com o material de estudo se algo parecer estranho.</p>
      </div>
    );
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        disabled={pendente}
        className="self-start rounded-lg border border-violet-300 bg-white px-3 py-2 text-sm font-medium text-violet-800 hover:bg-violet-50 disabled:opacity-60"
        onClick={() =>
          iniciar(async () => {
            const r = await explicarErro(respostaId);
            if (r.ok && r.explicacao) setExp(r.explicacao);
            else setErro(r.mensagem);
          })
        }
      >
        {pendente ? "O professor está analisando…" : "Por que errei? (professor)"}
      </button>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
    </div>
  );
}
