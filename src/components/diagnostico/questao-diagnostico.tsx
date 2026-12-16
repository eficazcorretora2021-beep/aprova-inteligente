"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { responderDiagnostico } from "@/lib/diagnostico/acoes";
import { Aviso } from "@/components/formulario";

type Props = {
  diagnosticoId: string;
  questao: { id: string; numero: number; total: number; enunciado: string; tipo: string; alternativas: { letra: string; texto: string }[] };
};

/** Uma questão por vez, com tempo de resposta. O gabarito não vem para o navegador. */
export function QuestaoDiagnostico({ diagnosticoId, questao }: Props) {
  const router = useRouter();
  const inicio = useRef(0);
  const [escolha, setEscolha] = useState("");
  const [confianca, setConfianca] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  useEffect(() => {
    inicio.current = Date.now();
  }, [questao.id]);

  const opcoes = questao.tipo === "certo_errado"
    ? [{ letra: "C", texto: "Certo" }, { letra: "E", texto: "Errado" }]
    : questao.alternativas;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (!escolha) return setErro("Escolha uma resposta.");
        iniciar(async () => {
          const r = await responderDiagnostico({
            diagnosticoId,
            questaoId: questao.id,
            resposta: escolha,
            tempoSegundos: Math.min(3600, Math.round((Date.now() - inicio.current) / 1000)),
            confianca,
          });
          if (!r.ok) return setErro(r.mensagem);
          setEscolha("");
          setConfianca(null);
          setErro(null);
          router.refresh();
        });
      }}
    >
      <p className="text-sm text-slate-500">Questão {questao.numero} de {questao.total}</p>
      <p className="whitespace-pre-line text-slate-900">{questao.enunciado}</p>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Alternativas</legend>
        {opcoes.map((o) => (
          <label key={o.letra} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm ${escolha === o.letra ? "border-indigo-600 bg-indigo-50" : "border-slate-200"}`}>
            <input type="radio" name="resposta" value={o.letra} checked={escolha === o.letra} onChange={() => setEscolha(o.letra)} className="mt-0.5" />
            <span><strong>{questao.tipo === "certo_errado" ? "" : `(${o.letra}) `}</strong>{o.texto}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="flex flex-wrap items-center gap-2 text-sm">
        <legend className="mb-1 text-slate-600">Quão seguro(a) você está? (opcional)</legend>
        {[[1, "Chutei"], [3, "Mais ou menos"], [5, "Tenho certeza"]].map(([v, r]) => (
          <label key={v} className="flex items-center gap-1 rounded-full border border-slate-300 px-3 py-1">
            <input type="radio" name="confianca" checked={confianca === v} onChange={() => setConfianca(v as number)} /> {r}
          </label>
        ))}
      </fieldset>
      <button type="submit" disabled={pendente} className="self-start rounded-lg bg-indigo-700 px-4 py-2.5 font-semibold text-white hover:bg-indigo-800 disabled:opacity-60">
        {pendente ? "Registrando…" : "Responder"}
      </button>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
    </form>
  );
}
