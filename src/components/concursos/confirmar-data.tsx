"use client";

import { useActionState } from "react";
import { confirmarDataProva, type EstadoData } from "@/lib/concursos/acoes";
import { formatarData } from "@/lib/datas";
import { Aviso, BotaoEnviar } from "@/components/formulario";

type Candidato = { data: string; trecho: string };

export function ConfirmarData({
  concursoId,
  candidatos,
  atual,
  confirmada,
}: {
  concursoId: string;
  candidatos: Candidato[];
  atual: string | null;
  confirmada: boolean;
}) {
  const [estado, acao] = useActionState<EstadoData, FormData>(confirmarDataProva.bind(null, concursoId), {});
  const unicos = candidatos.filter((c, i) => candidatos.findIndex((x) => x.data === c.data) === i).slice(0, 4);
  const padrao = atual ?? unicos[0]?.data ?? "outra";

  return (
    <form action={acao} className="flex flex-col gap-3">
      {confirmada && atual && <p className="text-sm text-emerald-800">Data confirmada: {formatarData(atual)}. Você pode mudar quando quiser.</p>}
      {unicos.map((c) => (
        <label key={c.data} className="flex items-start gap-2 rounded-lg border border-slate-200 p-3 text-sm has-[:checked]:border-indigo-600 has-[:checked]:bg-indigo-50">
          <input type="radio" name="escolha" value={c.data} defaultChecked={padrao === c.data} className="mt-1" />
          <span>
            <strong>{formatarData(c.data)}</strong> (encontrada no edital)
            <span className="mt-1 block text-slate-600">“…{c.trecho}…”</span>
          </span>
        </label>
      ))}
      <input type="hidden" name="trecho" value={unicos[0]?.trecho ?? ""} />
      <label className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-3 text-sm has-[:checked]:border-indigo-600 has-[:checked]:bg-indigo-50">
        <input type="radio" name="escolha" value="outra" defaultChecked={padrao === "outra" || (!!atual && !unicos.some((c) => c.data === atual))} />
        Outra data:
        <input
          type="date"
          name="outra_data"
          defaultValue={atual && !unicos.some((c) => c.data === atual) ? atual : ""}
          aria-label="Outra data da prova"
          className="rounded-lg border border-slate-300 px-2 py-1.5"
        />
      </label>
      <label className="flex items-center gap-2 rounded-lg border border-slate-200 p-3 text-sm has-[:checked]:border-indigo-600 has-[:checked]:bg-indigo-50">
        <input type="radio" name="escolha" value="indefinida" />
        A data ainda não foi definida (planejamento provisório)
      </label>
      {estado.mensagem && <Aviso tipo={estado.sucesso ? "sucesso" : "erro"}>{estado.mensagem}</Aviso>}
      <BotaoEnviar>Confirmar data da prova</BotaoEnviar>
    </form>
  );
}
