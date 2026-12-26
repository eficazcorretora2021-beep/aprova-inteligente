"use client";

import { useState } from "react";
import { NIVEIS, ROTULO_NIVEL, type Nivel } from "@/lib/provas/cargos";
import { chave } from "@/lib/edital/texto";
import type { GrupoCargo } from "@/lib/provas/descobrir";

const anos = (g: GrupoCargo) => [...new Set(g.provas.map((p) => p.ano).filter(Boolean))].join(", ");

function detalhe(g: GrupoCargo) {
  const nivel = g.nivel ? `${ROTULO_NIVEL[g.nivel]}${g.nivelConfirmado ? "" : " (provável, confira no edital)"}` : "Escolaridade não informada";
  const n = g.provas.length;
  const provas = n ? `${n} ${n === 1 ? "prova" : "provas"}${anos(g) ? ` (${anos(g)})` : ""}` : "nenhuma prova achada ainda";
  return `${nivel} · ${provas}`;
}

/** A pessoa escolhe a escolaridade e vê os cargos do concurso, sem precisar saber o nome do cargo. */
export function EscolhaCargo({ grupos, aoEscolher }: { grupos: GrupoCargo[]; aoEscolher: (g: GrupoCargo) => void }) {
  const [nivel, setNivel] = useState<Nivel | "todos" | null>(null);
  const [filtro, setFiltro] = useState("");
  const niveis = NIVEIS.filter((n) => n !== "fundamental" || grupos.some((g) => g.nivel === n));
  const quantos = (n: Nivel) => grupos.filter((g) => g.nivel === n).length;
  // Quem está sem escolaridade informada aparece em qualquer opção, para nenhum cargo sumir
  const doNivel = grupos.filter((g) => nivel === "todos" || g.nivel === nivel || !g.nivel);
  const visiveis = doNivel.filter((g) => chave(g.cargo).includes(chave(filtro)));
  const opcao = (ativo: boolean) =>
    `rounded-lg border px-4 py-2.5 text-left font-medium ${ativo ? "border-indigo-700 bg-indigo-700 text-white" : "border-slate-300 bg-white text-slate-900 hover:border-indigo-600 hover:bg-indigo-50"}`;

  return (
    <div className="flex flex-col gap-4">
      <fieldset>
        <legend className="mb-2 font-medium text-slate-900">Qual é a escolaridade?</legend>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {niveis.map((n) => (
            <button key={n} type="button" aria-pressed={nivel === n} onClick={() => setNivel(n)} className={opcao(nivel === n)}>
              {ROTULO_NIVEL[n]} ({quantos(n)})
            </button>
          ))}
          <button type="button" aria-pressed={nivel === "todos"} onClick={() => setNivel("todos")} className={opcao(nivel === "todos")}>
            Ver todos ({grupos.length})
          </button>
        </div>
      </fieldset>

      {nivel && (
        <div className="flex flex-col gap-2">
          <p className="font-medium text-slate-900">Para qual cargo você vai estudar?</p>
          {doNivel.length > 10 && (
            <input
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
              aria-label="Filtrar cargos"
              placeholder="Filtrar cargos"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-200"
            />
          )}
          {visiveis.length === 0 && <p className="text-sm text-slate-600">Nenhum cargo encontrado nesta opção. Veja em “Ver todos”.</p>}
          <ul className="flex flex-col gap-2">
            {visiveis.map((g) => (
              <li key={g.cargo}>
                <button type="button" onClick={() => aoEscolher(g)} className="w-full rounded-lg border border-slate-300 bg-white p-3 text-left hover:border-indigo-600 hover:bg-indigo-50">
                  <span className="block break-words font-medium text-slate-900">{g.cargo}</span>
                  <span className="text-sm text-slate-600">{detalhe(g)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
