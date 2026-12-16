"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Aviso } from "@/components/formulario";
import { responderQuestaoBateria, type Correcao } from "@/lib/questoes/acoes";
import { ProfessorErro } from "./professor-erro";
import { BotaoReportar } from "./acoes-bateria";

export type QuestaoTela = {
  id: string;
  enunciado: string;
  tipo: string;
  alternativas: { letra: string; texto: string }[];
  origemRotulo: string;
  origemAviso: string | null;
};

const letraParaTexto = (tipo: string, l: string) => (tipo === "certo_errado" ? (l === "C" ? "Certo" : "Errado") : l);

/** Uma questão por vez com correção imediata. O gabarito só chega depois de responder. */
export function QuestaoBateria({ atividadeId, questao, numero, total }: { atividadeId: string; questao: QuestaoTela; numero: number; total: number }) {
  const router = useRouter();
  const inicio = useRef(0);
  const [escolha, setEscolha] = useState("");
  const [correcao, setCorrecao] = useState<Correcao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  useEffect(() => {
    inicio.current = Date.now();
  }, [questao.id]);

  const opcoes = questao.tipo === "certo_errado" ? [{ letra: "C", texto: "Certo" }, { letra: "E", texto: "Errado" }] : questao.alternativas;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">Questão {numero} de {total}</p>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">{questao.origemRotulo}</span>
      </div>
      {questao.origemAviso && <p className="text-xs text-amber-800">{questao.origemAviso}</p>}
      <p className="whitespace-pre-line break-words text-slate-900">{questao.enunciado}</p>
      <form
        className="flex flex-col gap-3"
        onSubmit={(ev) => {
          ev.preventDefault();
          if (correcao) return;
          if (!escolha) return setErro("Escolha uma resposta.");
          iniciar(async () => {
            const r = await responderQuestaoBateria({
              atividadeId,
              questaoId: questao.id,
              resposta: escolha,
              tempoSegundos: Math.min(3600, Math.round((Date.now() - inicio.current) / 1000)),
            });
            if (!r.ok) return setErro(r.mensagem);
            setErro(null);
            setCorrecao(r);
          });
        }}
      >
        <fieldset className="flex flex-col gap-2" disabled={!!correcao}>
          <legend className="sr-only">Alternativas</legend>
          {opcoes.map((o) => {
            const certa = correcao && o.letra === correcao.gabarito;
            const errada = correcao && !correcao.correta && o.letra === escolha;
            return (
              <label
                key={o.letra}
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm ${
                  certa ? "border-emerald-500 bg-emerald-50" : errada ? "border-red-400 bg-red-50" : escolha === o.letra ? "border-indigo-600 bg-indigo-50" : "border-slate-200"
                }`}
              >
                <input type="radio" name="resposta" value={o.letra} checked={escolha === o.letra} onChange={() => setEscolha(o.letra)} className="mt-0.5" />
                <span className="break-words">
                  <strong>{questao.tipo === "certo_errado" ? "" : `(${o.letra}) `}</strong>
                  {o.texto}
                </span>
              </label>
            );
          })}
        </fieldset>
        {!correcao && (
          <button type="submit" disabled={pendente} className="self-start rounded-lg bg-indigo-700 px-4 py-2.5 font-semibold text-white hover:bg-indigo-800 disabled:opacity-60">
            {pendente ? "Corrigindo…" : "Responder"}
          </button>
        )}
      </form>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {correcao && (
        <div className="flex flex-col gap-3">
          <Aviso tipo={correcao.correta ? "sucesso" : "erro"}>
            {correcao.correta ? "Você acertou!" : `Você errou. Gabarito: ${letraParaTexto(questao.tipo, correcao.gabarito ?? "")}.`}
          </Aviso>
          {correcao.comentario && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800">
              <p className="font-medium">Comentário</p>
              <p className="whitespace-pre-line">{correcao.comentario}</p>
            </div>
          )}
          {!correcao.correta && correcao.respostaId && <ProfessorErro respostaId={correcao.respostaId} />}
          <BotaoReportar questaoId={questao.id} />
          <button type="button" onClick={() => router.refresh()} className="self-start rounded-lg bg-indigo-700 px-4 py-2.5 font-semibold text-white hover:bg-indigo-800">
            {numero < total ? "Próxima questão" : "Ver o fim da bateria"}
          </button>
        </div>
      )}
    </div>
  );
}
