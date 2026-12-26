"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Aviso } from "@/components/formulario";
import { SimuladoProvasReais } from "@/components/simulados/simulado-provas-reais";
import { calcularAnalise } from "@/lib/provas/acoes";
import { criarConcursoRapido, descobrirProvas, importarConteudoDoEdital, importarProvaAutomatica, type LinkManual } from "@/lib/provas/automatico";
import type { Descoberta, GrupoCargo, ProvaAchada } from "@/lib/provas/descobrir";

type Situacao = { prova: ProvaAchada; estado: "espera" | "lendo" | "ok" | "erro"; mensagem?: string };
type Fase = "inicio" | "procurando" | "cargo" | "baixando" | "fim";

const botao = "self-start rounded-lg bg-indigo-700 px-4 py-2.5 font-semibold text-white hover:bg-indigo-800 disabled:opacity-60";
const anos = (g: GrupoCargo) => [...new Set(g.provas.map((p) => p.ano).filter(Boolean))].join(", ");
const FALHOU = "A conexão falhou. Tente de novo.";

/**
 * A pessoa escreve só o nome do concurso. O sistema acha as provas de todos os anos nos
 * sites das bancas, baixa os cadernos e gabaritos e deixa as questões prontas para simulado.
 * Sem `concurso`, também cadastra o concurso.
 */
export function BuscaAutomatica({ concurso }: { concurso: { id: string; nome: string; cargo: string } | null }) {
  const router = useRouter();
  const [nome, setNome] = useState(concurso?.nome ?? "");
  const [fase, setFase] = useState<Fase>("inicio");
  const [erro, setErro] = useState<string | null>(null);
  const [achado, setAchado] = useState<Descoberta | null>(null);
  const [links, setLinks] = useState<LinkManual[]>([]);
  const [itens, setItens] = useState<Situacao[]>([]);
  const [conteudo, setConteudo] = useState<string | null>(null);
  const [concursoId, setConcursoId] = useState(concurso?.id ?? null);
  // Buscar de novo com o mesmo nome e cargo continua no concurso já criado, sem duplicar
  const criado = useRef<{ nome: string; cargo: string; id: string } | null>(null);
  const [prontas, setProntas] = useState(0);
  const ocupado = fase === "procurando" || fase === "baixando";

  async function procurar() {
    setErro(null);
    setLinks([]);
    setItens([]);
    setConteudo(null);
    setProntas(0);
    setFase("procurando");
    try {
      const r = await descobrirProvas({ nome, cargo: concurso?.cargo ?? null });
      setLinks(r.links ?? []);
      setAchado(r.descoberta ?? null);
      if (!r.ok || !r.descoberta) {
        setErro(r.mensagem);
        return setFase("inicio");
      }
      const grupos = r.descoberta.grupos;
      const meu = concurso ? grupos.find((g) => g.cargo === concurso.cargo) : null;
      if (meu || grupos.length === 1) return baixar(meu ?? grupos[0], r.descoberta);
      setFase("cargo");
    } catch {
      setErro(FALHOU);
      setFase("inicio");
    }
  }

  async function baixar(grupo: GrupoCargo, d: Descoberta) {
    setFase("baixando");
    const estados: Situacao[] = grupo.provas.map((prova) => ({ prova, estado: "espera" }));
    const mostrar = (i: number, s: Partial<Situacao>) => {
      estados[i] = { ...estados[i], ...s };
      setItens([...estados]);
    };
    setItens([...estados]);
    const mesmo = criado.current?.nome === nome.trim() && criado.current.cargo === grupo.cargo ? criado.current.id : null;
    let id = concurso?.id ?? mesmo;
    try {
      if (!id) {
        const c = await criarConcursoRapido({ nome: nome.trim(), cargo: grupo.cargo, orgao: d.orgao, banca: grupo.provas[0]?.banca ?? null });
        if (!c.ok || !c.concursoId) {
          setErro(c.mensagem);
          return setFase("inicio");
        }
        id = c.concursoId;
        criado.current = { nome: nome.trim(), cargo: grupo.cargo, id };
      }
      setConcursoId(id);
      if (grupo.edital) {
        setConteudo("Lendo as disciplinas do último edital…");
        const e = await importarConteudoDoEdital(id, grupo.edital);
        setConteudo(e.ok ? e.mensagem : `${e.mensagem} Vamos usar as disciplinas das próprias provas.`);
      }
    } catch {
      setConteudo("Não conseguimos ler o último edital. Vamos usar as disciplinas das próprias provas.");
    }
    if (!id) {
      setErro(FALHOU);
      return setFase("inicio");
    }
    let total = 0;
    let conteudoDasProvas = false;
    // Uma de cada vez: a primeira prova pode criar as disciplinas que as outras usam
    for (let i = 0; i < estados.length; i++) {
      mostrar(i, { estado: "lendo" });
      try {
        const r = await importarProvaAutomatica({ concursoId: id, nomesOrgao: d.nomesOrgao, conteudoDasProvas, prova: estados[i].prova });
        conteudoDasProvas = r.conteudoDasProvas;
        total += r.prontas;
        mostrar(i, { estado: r.ok ? "ok" : "erro", mensagem: r.mensagem });
      } catch {
        mostrar(i, { estado: "erro", mensagem: FALHOU });
      }
    }
    if (total) await calcularAnalise(id).catch(() => null);
    setProntas(total);
    setFase("fim");
    router.refresh();
  }

  const maisNova = Math.max(0, ...itens.filter((i) => i.estado === "ok").map((i) => i.prova.ano ?? 0));
  const faltaUltima = fase === "fim" && achado?.ultimo && achado.ultimo.ano > maisNova;

  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void procurar();
        }}
      >
        <label className="flex flex-col gap-1 text-sm font-medium text-slate-800">
          Qual é o concurso?
          <input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            disabled={ocupado}
            required
            minLength={2}
            maxLength={200}
            placeholder="Ex.: BNB"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-200"
          />
        </label>
        <button type="submit" disabled={ocupado || nome.trim().length < 2} className={botao}>
          {fase === "procurando" ? "Procurando nos sites das bancas…" : fase === "baixando" ? "Baixando as provas…" : "Buscar provas anteriores"}
        </button>
      </form>

      {ocupado && <p role="status" className="text-sm text-slate-600">Pode levar alguns minutos. Deixe esta página aberta.</p>}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      {achado?.ultimo && fase !== "inicio" && (
        <p className="text-sm text-slate-700">
          Último concurso encontrado: <strong>{achado.ultimo.ano}</strong>
          {achado.ultimo.banca ? `, banca ${achado.ultimo.banca}` : ""}.
        </p>
      )}

      {fase === "cargo" && achado && (
        <div className="flex flex-col gap-2">
          <p className="font-medium text-slate-900">Para qual cargo você vai estudar?</p>
          <ul className="flex flex-col gap-2">
            {achado.grupos.map((g) => (
              <li key={g.cargo}>
                <button
                  type="button"
                  onClick={() => void baixar(g, achado)}
                  className="w-full rounded-lg border border-slate-300 bg-white p-3 text-left hover:border-indigo-600 hover:bg-indigo-50"
                >
                  <span className="block font-medium text-slate-900">{g.cargo}</span>
                  <span className="text-sm text-slate-600">{g.provas.length} prova(s){anos(g) ? ` · ${anos(g)}` : ""}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {conteudo && <p className="text-sm text-slate-700">{conteudo}</p>}
      {itens.length > 0 && (
        <ul className="flex flex-col gap-2">
          {itens.map((i) => (
            <li key={i.prova.caderno} className="rounded-lg border border-slate-200 p-3 text-sm">
              <p className="break-words font-medium text-slate-900">{i.prova.nome}</p>
              <p className={i.estado === "erro" ? "text-red-700" : i.estado === "ok" ? "text-emerald-700" : "text-slate-500"}>
                {i.estado === "espera" ? "Na fila" : i.estado === "lendo" ? "Baixando e lendo…" : i.mensagem}
              </p>
              {i.estado === "erro" && (
                <a href={i.prova.caderno} target="_blank" rel="noopener noreferrer" className="text-indigo-700 underline">Abrir no site da banca</a>
              )}
            </li>
          ))}
        </ul>
      )}

      {fase === "fim" && concursoId && (
        <div className="flex flex-col gap-3">
          {prontas > 0 ? <Aviso tipo="sucesso">Pronto: {prontas} questões de provas reais, com gabarito.</Aviso> : <Aviso tipo="erro">Nenhuma questão com gabarito ficou pronta. Veja o motivo em cada prova acima.</Aviso>}
          {faltaUltima && (
            <Aviso tipo="info">
              A prova de {achado!.ultimo!.ano} não pôde ser baixada automaticamente. Se você baixar o PDF dela, pode enviar em “Provas anteriores”.
            </Aviso>
          )}
          {prontas > 0 && <SimuladoProvasReais concursoId={concursoId} />}
          {!concurso && <Link href={`/concursos/${concursoId}`} className="text-indigo-700 underline">Abrir o concurso</Link>}
        </div>
      )}

      {links.length > 0 && (fase === "fim" || erro) && (
        <details open={Boolean(erro) || Boolean(faltaUltima)} className="text-sm">
          <summary className="cursor-pointer font-medium text-indigo-700">Outros links sobre este concurso</summary>
          <ul className="mt-2 flex flex-col gap-1.5">
            {links.map((l) => (
              <li key={l.url} className="break-words">
                <a href={l.url} target="_blank" rel="noopener noreferrer" className="text-indigo-700 underline">{l.titulo}</a> <span className="text-slate-500">({l.dominio})</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
