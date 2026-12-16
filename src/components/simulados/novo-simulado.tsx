"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Aviso } from "@/components/formulario";
import { criarSimulado } from "@/lib/simulados/acoes";

type Disciplina = { id: string; nome: string; prevista: number | null; assuntos: { id: string; nome: string }[] };
type Tipo = "assunto" | "disciplina" | "conjunto" | "completo";

const TIPOS: { valor: Tipo; rotulo: string; dica: string }[] = [
  { valor: "assunto", rotulo: "Por assunto", dica: "Um assunto específico (padrão: 10 questões)." },
  { valor: "disciplina", rotulo: "Por disciplina", dica: "Uma disciplina inteira (padrão: 20 questões)." },
  { valor: "conjunto", rotulo: "Conjunto de disciplinas", dica: "Duas ou mais disciplinas (padrão: 30 questões)." },
  { valor: "completo", rotulo: "Completo", dica: "Todas as disciplinas, na distribuição do edital quando ele informa as quantidades." },
];

const campo = "rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900";

export function NovoSimulado({ concursoId, disciplinas, bloqueio }: { concursoId: string; disciplinas: Disciplina[]; bloqueio: string | null }) {
  const router = useRouter();
  const [tipo, setTipo] = useState<Tipo>("disciplina");
  const [disc, setDisc] = useState(disciplinas[0]?.id ?? "");
  const [assunto, setAssunto] = useState("");
  const [varias, setVarias] = useState<string[]>([]);
  const [total, setTotal] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();
  const assuntosDaDisc = disciplinas.find((d) => d.id === disc)?.assuntos ?? [];
  const edital = disciplinas.length > 0 && disciplinas.every((d) => d.prevista && d.prevista > 0);

  if (bloqueio) return <Aviso tipo="info">{bloqueio}</Aviso>;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setMsg(null);
        iniciar(async () => {
          const r = await criarSimulado({
            concursoId,
            tipo,
            disciplinaIds: tipo === "disciplina" ? [disc] : tipo === "conjunto" ? varias : [],
            assuntoId: tipo === "assunto" ? assunto || null : null,
            total: total ? Number(total) : null,
          });
          setMsg({ ok: r.ok, texto: r.mensagem });
          if (r.ok && r.simuladoId) router.push(`/concursos/${concursoId}/simulados/${r.simuladoId}`);
        });
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium text-slate-800">Tipo de simulado</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {TIPOS.map((t) => (
            <label key={t.valor} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm ${tipo === t.valor ? "border-indigo-600 bg-indigo-50" : "border-slate-200"}`}>
              <input type="radio" name="tipo" value={t.valor} checked={tipo === t.valor} onChange={() => setTipo(t.valor)} className="mt-0.5" />
              <span>
                <strong className="block text-slate-900">{t.rotulo}</strong>
                <span className="text-slate-600">{t.dica}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {(tipo === "disciplina" || tipo === "assunto") && (
        <div className="flex flex-col gap-1 text-sm font-medium text-slate-800">
          <label htmlFor="simulado-disciplina">Disciplina</label>
          <select id="simulado-disciplina" value={disc} onChange={(e) => { setDisc(e.target.value); setAssunto(""); }} className={campo}>
            {disciplinas.map((d) => <option key={d.id} value={d.id}>{d.nome}</option>)}
          </select>
        </div>
      )}
      {tipo === "assunto" && (
        <div className="flex flex-col gap-1 text-sm font-medium text-slate-800">
          <label htmlFor="simulado-assunto">Assunto</label>
          <select id="simulado-assunto" value={assunto} onChange={(e) => setAssunto(e.target.value)} className={campo} required>
            <option value="">Escolha o assunto</option>
            {assuntosDaDisc.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
          </select>
        </div>
      )}
      {tipo === "conjunto" && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-slate-800">Disciplinas (escolha duas ou mais)</legend>
          {disciplinas.map((d) => (
            <label key={d.id} className="flex items-center gap-2 text-sm text-slate-800">
              <input type="checkbox" checked={varias.includes(d.id)} onChange={(e) => setVarias(e.target.checked ? [...varias, d.id] : varias.filter((x) => x !== d.id))} />
              {d.nome}
            </label>
          ))}
        </fieldset>
      )}
      <label className="flex flex-col gap-1 text-sm font-medium text-slate-800">
        Quantidade de questões (opcional)
        <input type="number" inputMode="numeric" min={5} max={120} value={total} onChange={(e) => setTotal(e.target.value)} className={`${campo} sm:max-w-40`} placeholder="Padrão" />
        <span className="text-xs font-normal text-slate-500">
          {tipo === "completo"
            ? edital
              ? "Deixe em branco para usar a quantidade de questões de cada disciplina prevista no edital."
              : "O edital cadastrado não informa as quantidades de todas as disciplinas: a distribuição será estimada pelo peso e marcada como estimada."
            : "Entre 5 e 120."}
        </span>
      </label>
      <button type="submit" disabled={pendente} className="self-start rounded-lg bg-indigo-700 px-4 py-2.5 font-semibold text-white hover:bg-indigo-800 disabled:opacity-60">
        {pendente ? "Montando o simulado… (pode levar alguns segundos)" : "Montar simulado"}
      </button>
      {msg && <Aviso tipo={msg.ok ? "sucesso" : "erro"}>{msg.texto}</Aviso>}
    </form>
  );
}
