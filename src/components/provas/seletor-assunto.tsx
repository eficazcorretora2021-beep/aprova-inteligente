"use client";

import { useState, useTransition } from "react";
import { corrigirAssuntoDaQuestao } from "@/lib/provas/acoes";

export function SeletorAssunto({
  concursoId,
  questaoId,
  atual,
  opcoes,
  numero,
}: {
  concursoId: string;
  questaoId: string;
  atual: string | null;
  opcoes: { disciplina: string; assuntos: { id: string; nome: string }[] }[];
  numero: number | null;
}) {
  const [pendente, iniciar] = useTransition();
  const [salvo, setSalvo] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label={`Assunto da questão ${numero ?? ""}`}
        defaultValue={atual ?? ""}
        disabled={pendente}
        onChange={(e) =>
          iniciar(async () => {
            const r = await corrigirAssuntoDaQuestao(concursoId, questaoId, e.target.value || null);
            setSalvo(r.ok ? "Salvo" : r.mensagem);
          })
        }
        className="max-w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
      >
        <option value="">Sem assunto</option>
        {opcoes.map((g) => (
          <optgroup key={g.disciplina} label={g.disciplina}>
            {g.assuntos.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
          </optgroup>
        ))}
      </select>
      {salvo && <span role="status" className="text-xs text-emerald-700">{salvo}</span>}
    </div>
  );
}
