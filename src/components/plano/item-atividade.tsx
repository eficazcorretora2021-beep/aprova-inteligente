import Link from "next/link";
import { StatusAtividade } from "./status-atividade";
import { formatarData } from "@/lib/datas";

export const TIPO: Record<string, string> = {
  estudo: "Estudo",
  recuperacao: "Reforço",
  revisao: "Revisão",
  reforco_aula: "Aula de reforço",
  revisao_leve: "Revisão leve",
  descanso: "Descanso",
};
export const STATUS: Record<string, string> = { pendente: "Pendente", concluida: "Concluída", adiada: "Adiada", nao_realizada: "Não realizada" };
const COR_DESTAQUE = { alerta: "bg-amber-100 text-amber-900", critico: "bg-red-100 text-red-900", info: "bg-sky-100 text-sky-900" } as const;

export type Atividade = {
  id: string; data: string; ordem: number; tipo: string; status: string; objetivo: string | null; tempo_sugerido_min: number | null;
  qtd_questoes: number; proxima_revisao: string | null; assunto_id: string | null; assuntos: { nome: string; disciplinas: { nome: string } } | null;
};

/** Uma atividade do plano, com botão para começar e marcação de situação. Usada no plano e no painel. */
export function ItemAtividade({ a, concursoId, destaque, data }: { a: Atividade; concursoId: string; destaque?: { texto: string; tom: "alerta" | "critico" | "info" }[]; data?: boolean }) {
  const titulo = a.assuntos ? `${a.assuntos.disciplinas.nome}: ${a.assuntos.nome}` : TIPO[a.tipo];
  return (
    <li className={`rounded-xl border p-3 ${a.status === "concluida" ? "border-emerald-200 bg-emerald-50/40" : "border-slate-200 bg-white"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            {TIPO[a.tipo]} · {STATUS[a.status]}
            {data ? ` · ${formatarData(a.data)}` : ""}
          </p>
          <p className="font-medium text-slate-900">{titulo}</p>
        </div>
        <p className="text-sm text-slate-600">
          {a.tempo_sugerido_min ? `${a.tempo_sugerido_min} min` : ""}
          {a.qtd_questoes ? ` · ${a.qtd_questoes} questões` : ""}
        </p>
      </div>
      {destaque && destaque.length > 0 && (
        <ul className="mt-1 flex flex-wrap gap-1.5">
          {destaque.map((d) => (
            <li key={d.texto} className={`rounded-full px-2 py-0.5 text-xs font-medium ${COR_DESTAQUE[d.tom]}`}>{d.texto}</li>
          ))}
        </ul>
      )}
      {a.objetivo && <p className="mt-1 text-sm text-slate-700">{a.objetivo}</p>}
      {a.proxima_revisao && <p className="mt-1 text-xs text-slate-500">Próxima revisão: {formatarData(a.proxima_revisao)}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {a.assuntos && (a.tipo === "estudo" || a.tipo === "recuperacao" || a.tipo === "revisao") && (
          <Link
            href={`/concursos/${concursoId}/atividades/${a.id}`}
            aria-label={`${a.status === "concluida" ? "Ver resultado" : "Começar"}: ${titulo}`}
            className="rounded-md bg-indigo-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-800"
          >
            {a.status === "concluida" ? "Ver resultado" : "Começar"}
          </Link>
        )}
        {a.tipo === "reforco_aula" && a.assunto_id && (
          <Link href={`/concursos/${concursoId}/reforco/${a.assunto_id}`} aria-label={`Abrir a aula: ${titulo}`} className="rounded-md bg-indigo-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-800">
            Abrir a aula
          </Link>
        )}
        <StatusAtividade id={a.id} status={a.status} rotulo={titulo} />
      </div>
    </li>
  );
}

