"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Aviso } from "@/components/formulario";
import { descartarSimulado, finalizarSimulado, responderSimulado } from "@/lib/simulados/acoes";

export type QuestaoSimuladoTela = {
  id: string;
  enunciado: string;
  tipo: string;
  alternativas: { letra: string; texto: string }[];
  origemRotulo: string;
  origemAviso: string | null;
  disciplina: string;
};

const principal = "rounded-lg bg-indigo-700 px-4 py-2.5 font-semibold text-white hover:bg-indigo-800 disabled:opacity-60";
const secundario = "rounded-lg border border-slate-300 bg-white px-4 py-2.5 font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60";

/** Uma questão por vez, sem correção: a resposta pode ser trocada até finalizar o simulado. Use `key` por questão. */
export function QuestaoSimulado({
  simuladoId, questao, numero, total, respostaAtual, base,
}: { simuladoId: string; questao: QuestaoSimuladoTela; numero: number; total: number; respostaAtual: string | null; base: string }) {
  const router = useRouter();
  const inicio = useRef(0);
  const [escolha, setEscolha] = useState(respostaAtual ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  useEffect(() => {
    inicio.current = Date.now();
  }, [questao.id]);
  const opcoes = questao.tipo === "certo_errado" ? [{ letra: "C", texto: "Certo" }, { letra: "E", texto: "Errado" }] : questao.alternativas;
  const ir = (n: number) => router.push(`${base}?q=${n}`);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (!escolha) return setErro("Escolha uma resposta ou use “Pular”.");
        iniciar(async () => {
          if (escolha !== respostaAtual) {
            const r = await responderSimulado({
              simuladoId, questaoId: questao.id, resposta: escolha,
              tempoSegundos: Math.min(3600, Math.round((Date.now() - inicio.current) / 1000)),
            });
            if (!r.ok) return setErro(r.mensagem);
          }
          if (numero < total) ir(numero + 1);
          else router.refresh();
        });
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">Questão {numero} de {total} · {questao.disciplina}</p>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">{questao.origemRotulo}</span>
      </div>
      {questao.origemAviso && <p className="text-xs text-amber-800">{questao.origemAviso}</p>}
      <p className="whitespace-pre-line break-words text-slate-900">{questao.enunciado}</p>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Alternativas</legend>
        {opcoes.map((o) => (
          <label key={o.letra} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm ${escolha === o.letra ? "border-indigo-600 bg-indigo-50" : "border-slate-200"}`}>
            <input type="radio" name="resposta" value={o.letra} checked={escolha === o.letra} onChange={() => setEscolha(o.letra)} className="mt-0.5" />
            <span className="break-words">
              <strong>{questao.tipo === "certo_errado" ? "" : `(${o.letra}) `}</strong>
              {o.texto}
            </span>
          </label>
        ))}
      </fieldset>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <div className="flex flex-wrap gap-2">
        {numero > 1 && <button type="button" className={secundario} onClick={() => ir(numero - 1)}>Anterior</button>}
        <button type="submit" disabled={pendente} className={principal}>
          {pendente ? "Salvando…" : numero < total ? "Salvar e ir para a próxima" : "Salvar resposta"}
        </button>
        {numero < total && <button type="button" className={secundario} onClick={() => ir(numero + 1)}>Pular</button>}
      </div>
    </form>
  );
}

export function FinalizarSimulado({ simuladoId, emBranco }: { simuladoId: string; emBranco: number }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [confirmar, setConfirmar] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  return (
    <div className="flex flex-col gap-2">
      {!confirmar ? (
        <button type="button" className={`self-start ${principal}`} onClick={() => setConfirmar(true)}>Finalizar simulado</button>
      ) : (
        <div className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <p>
            {emBranco > 0 ? `Você deixou ${emBranco} questão(ões) em branco; elas contam como não respondidas. ` : ""}
            Depois de finalizar, as respostas não podem mais ser trocadas.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pendente}
              className={principal}
              onClick={() =>
                iniciar(async () => {
                  const r = await finalizarSimulado(simuladoId);
                  setMsg({ ok: r.ok, texto: r.mensagem });
                  if (r.ok) router.refresh();
                })
              }
            >
              {pendente ? "Corrigindo…" : "Sim, finalizar e corrigir"}
            </button>
            <button type="button" className={secundario} onClick={() => setConfirmar(false)}>Continuar respondendo</button>
          </div>
        </div>
      )}
      {msg && <Aviso tipo={msg.ok ? "sucesso" : "erro"}>{msg.texto}</Aviso>}
    </div>
  );
}

export function DescartarSimulado({ simuladoId, concursoId }: { simuladoId: string; concursoId: string }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [confirmar, setConfirmar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  if (!confirmar)
    return <button type="button" className="self-start text-sm text-slate-600 underline" onClick={() => setConfirmar(true)}>Descartar este simulado</button>;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span>Descartar o simulado e as respostas dadas?</span>
      <button
        type="button"
        disabled={pendente}
        className="rounded-lg bg-red-700 px-3 py-2 font-semibold text-white hover:bg-red-800 disabled:opacity-60"
        onClick={() =>
          iniciar(async () => {
            const r = await descartarSimulado(simuladoId);
            if (!r.ok) return setErro(r.mensagem);
            router.push(`/concursos/${concursoId}/simulados`);
          })
        }
      >
        Sim, descartar
      </button>
      <button type="button" className="underline" onClick={() => setConfirmar(false)}>Cancelar</button>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
    </div>
  );
}
