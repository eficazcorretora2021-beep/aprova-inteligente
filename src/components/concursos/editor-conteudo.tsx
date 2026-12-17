"use client";

import { useActionState, useState } from "react";
import { salvarConteudo, type EstadoConteudo } from "@/lib/concursos/acoes";
import type { DisciplinaEditavel } from "@/lib/concursos/arvore";
import { Aviso, BotaoEnviar } from "@/components/formulario";

const entradaClasse =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-200";

export function EditorConteudo({
  concursoId,
  inicial,
  doEdital,
}: {
  concursoId: string;
  inicial: DisciplinaEditavel[];
  /** Leitura mais recente do edital, para substituir o que já foi salvo. */
  doEdital?: DisciplinaEditavel[];
}) {
  const [lista, setLista] = useState<DisciplinaEditavel[]>(inicial.length ? inicial : [{ nome: "", qtd: "", peso: "", assuntos: "" }]);
  const [substituido, setSubstituido] = useState(false);
  const [estado, acao] = useActionState<EstadoConteudo, FormData>(salvarConteudo.bind(null, concursoId), {});

  const alterar = (i: number, campo: keyof DisciplinaEditavel, valor: string) =>
    setLista((l) => l.map((d, j) => (j === i ? { ...d, [campo]: valor } : d)));

  return (
    <form action={acao} className="flex flex-col gap-4">
      <input type="hidden" name="arvore" value={JSON.stringify(lista)} />
      {doEdital?.length && !substituido ? (
        <div className="flex flex-col gap-2 rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-950">
          <p>
            A leitura do edital encontrou {doEdital.length} disciplina(s) para o seu cargo. Você pode trocar o que está salvo
            abaixo por essa leitura e depois salvar.
          </p>
          <button
            type="button"
            onClick={() => {
              setLista(doEdital);
              setSubstituido(true);
            }}
            className="self-start rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white hover:bg-indigo-800"
          >
            Usar a leitura do edital
          </button>
        </div>
      ) : null}
      {substituido && <Aviso tipo="info">Preenchemos com a leitura do edital. Confira e clique em salvar para guardar.</Aviso>}
      <p className="text-sm text-slate-600">
        Um assunto por linha. Para um subassunto, comece a linha com hífen (-). Assuntos que você mantiver preservam o histórico de desempenho.
      </p>
      {lista.map((d, i) => (
        <fieldset key={i} className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4">
          <legend className="sr-only">Disciplina {i + 1}</legend>
          <div className="grid gap-3 sm:grid-cols-[1fr_8rem_6rem]">
            <label className="flex flex-col gap-1 text-sm font-medium text-slate-800">
              Disciplina
              <input className={entradaClasse} value={d.nome} onChange={(e) => alterar(i, "nome", e.target.value)} aria-label={`Nome da disciplina ${i + 1}`} />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium text-slate-800">
              Questões
              <input className={entradaClasse} inputMode="numeric" value={d.qtd} onChange={(e) => alterar(i, "qtd", e.target.value)} aria-label={`Questões da disciplina ${i + 1}`} />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium text-slate-800">
              Peso
              <input className={entradaClasse} inputMode="decimal" value={d.peso} onChange={(e) => alterar(i, "peso", e.target.value)} aria-label={`Peso da disciplina ${i + 1}`} />
            </label>
          </div>
          <label className="flex flex-col gap-1 text-sm font-medium text-slate-800">
            Assuntos
            <textarea
              className={`${entradaClasse} min-h-32 font-normal`}
              rows={Math.min(25, Math.max(4, d.assuntos.split("\n").length + 1))}
              value={d.assuntos}
              onChange={(e) => alterar(i, "assuntos", e.target.value)}
              aria-label={`Assuntos da disciplina ${i + 1}`}
            />
          </label>
          <button
            type="button"
            onClick={() => setLista((l) => l.filter((_, j) => j !== i))}
            className="self-start text-sm text-red-700 underline"
          >
            Remover disciplina
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        onClick={() => setLista((l) => [...l, { nome: "", qtd: "", peso: "", assuntos: "" }])}
        className="self-start rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
      >
        + Adicionar disciplina
      </button>
      {estado.mensagem && <Aviso tipo={estado.sucesso ? "sucesso" : "erro"}>{estado.mensagem}</Aviso>}
      <BotaoEnviar>Salvar conteúdo programático</BotaoEnviar>
    </form>
  );
}
