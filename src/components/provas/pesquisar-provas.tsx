"use client";

import { useState, useTransition } from "react";
import { pesquisarProvas, type ResultadoPesquisa } from "@/lib/provas/acoes";
import { Aviso } from "@/components/formulario";
import { FormularioProva } from "@/components/provas/formulario-prova";

/**
 * As sugestões da busca ficam só na tela (não são gravadas, por exigência dos termos
 * do provedor). Ao usar uma sugestão, o candidato confere e confirma os dados no
 * formulário; só então a prova é salva.
 */
export function PesquisarProvas({ concursoId, userId, padrao }: { concursoId: string; userId: string; padrao: { orgao: string | null; cargo: string | null } }) {
  const [pendente, iniciar] = useTransition();
  const [r, setR] = useState<ResultadoPesquisa | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        disabled={pendente}
        onClick={() => iniciar(async () => setR(await pesquisarProvas(concursoId)))}
        className="self-start rounded-lg bg-indigo-700 px-4 py-2.5 font-semibold text-white hover:bg-indigo-800 disabled:opacity-60"
      >
        {pendente ? "Pesquisando…" : "Pesquisar provas anteriores"}
      </button>
      {r && <Aviso tipo={r.ok ? "sucesso" : r.configurado ? "erro" : "info"}>{r.mensagem}</Aviso>}
      {!!r?.sugestoes?.length && (
        <>
          <p className="text-sm text-slate-600">
            As sugestões não ficam salvas: se sair desta página, pesquise de novo. Abra o link, confira se é a prova certa e use o botão para cadastrá-la.
          </p>
          <ul className="flex flex-col gap-3">
            {r.sugestoes.map((s) => (
              <li key={s.url} className="rounded-xl border border-slate-200 p-4">
                <p className="font-medium text-slate-900">{s.titulo}</p>
                <p className="text-sm text-slate-600">
                  {s.dominio} · confiabilidade {s.confiabilidade}/5{s.ehPdf ? " · PDF" : ""}
                </p>
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="break-all text-sm text-indigo-700 underline">{s.url}</a>
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-medium text-indigo-700">Usar esta prova</summary>
                  <div className="mt-3">
                    <FormularioProva
                      concursoId={concursoId}
                      userId={userId}
                      cpId={null}
                      valores={{ nome: s.titulo.slice(0, 200), ano: s.ano, banca_nome: s.banca, link: s.url, orgao: padrao.orgao, cargo: padrao.cargo }}
                      rotuloBotao="Confirmar prova"
                    />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
