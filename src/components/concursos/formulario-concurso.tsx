"use client";

import { useActionState } from "react";
import Link from "next/link";
import { salvarConcurso, type EstadoConcurso } from "@/lib/concursos/acoes";
import { DIAS, HORARIOS, NIVEIS, UFS } from "@/lib/concursos/validacao";
import { BANCAS } from "@/lib/edital/banca";
import { Aviso, BotaoEnviar, Campo } from "@/components/formulario";

export type ValoresConcurso = Partial<{
  nome: string; orgao: string | null; estado: string | null; municipio: string | null; cargo: string;
  banca_nome: string | null; numero_edital: string | null; data_publicacao_edital: string | null;
  data_prova: string | null; link_edital: string | null; horas_por_dia: number; dias_semana: number[];
  horario_preferencial: string | null; nivel_inicial: string; ja_estudou: boolean; data_inicio: string;
}>;

const classeSelect =
  "rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-200";

export function FormularioConcurso({ concursoId, valores: iniciais, hoje }: { concursoId: string | null; valores: ValoresConcurso; hoje: string }) {
  const [estado, acao] = useActionState<EstadoConcurso, FormData>(salvarConcurso.bind(null, concursoId), {});
  const e = estado.erros ?? {};
  // Depois de um erro, o formulário volta com o que a pessoa digitou.
  const enviados = estado.valores;
  const valores: ValoresConcurso = enviados
    ? {
        ...enviados,
        horas_por_dia: Number(enviados.horas_por_dia) || undefined,
        dias_semana: enviados.dias_semana.map(Number),
        ja_estudou: enviados.ja_estudou === "on",
      }
    : iniciais;
  const dias = valores.dias_semana ?? [1, 2, 3, 4, 5];

  return (
    <form key={JSON.stringify(enviados ?? null)} action={acao} className="flex flex-col gap-6" noValidate>
      {estado.mensagem && <Aviso tipo="erro">{estado.mensagem}</Aviso>}

      <fieldset className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
        <legend className="px-1 font-semibold text-slate-900">Concurso</legend>
        <div className="sm:col-span-2">
          <Campo rotulo="Nome do concurso *" name="nome" required defaultValue={valores.nome} erro={e.nome} placeholder="Ex.: Concurso Prefeitura de Campinas 2027" />
        </div>
        <Campo rotulo="Órgão ou instituição" name="orgao" defaultValue={valores.orgao ?? ""} erro={e.orgao} />
        <Campo rotulo="Cargo pretendido *" name="cargo" required defaultValue={valores.cargo} erro={e.cargo} />
        <div className="flex flex-col gap-1">
          <label htmlFor="campo-estado" className="text-sm font-medium text-slate-800">Estado</label>
          <select id="campo-estado" name="estado" defaultValue={valores.estado ?? ""} className={classeSelect}>
            <option value="">Nacional / não se aplica</option>
            {UFS.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
          </select>
        </div>
        <Campo rotulo="Município (se houver)" name="municipio" defaultValue={valores.municipio ?? ""} erro={e.municipio} />
        <div className="flex flex-col gap-1">
          <Campo rotulo="Banca organizadora" name="banca_nome" list="lista-bancas" defaultValue={valores.banca_nome ?? ""} erro={e.banca_nome} dica="Se não souber, deixe em branco. O edital pode indicar." />
          <datalist id="lista-bancas">{BANCAS.map((b) => <option key={b.sigla} value={b.sigla}>{b.nome}</option>)}</datalist>
        </div>
        <Campo rotulo="Número do edital" name="numero_edital" defaultValue={valores.numero_edital ?? ""} erro={e.numero_edital} />
        <Campo rotulo="Data de publicação do edital" name="data_publicacao_edital" type="date" defaultValue={valores.data_publicacao_edital ?? ""} erro={e.data_publicacao_edital} />
        <Campo rotulo="Data da prova" name="data_prova" type="date" defaultValue={valores.data_prova ?? ""} erro={e.data_prova} dica="Deixe em branco se ainda não foi definida." />
        <div className="sm:col-span-2">
          <Campo rotulo="Link oficial do edital" name="link_edital" type="url" inputMode="url" defaultValue={valores.link_edital ?? ""} erro={e.link_edital} placeholder="https://" />
        </div>
      </fieldset>

      <fieldset className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
        <legend className="px-1 font-semibold text-slate-900">Sua rotina de estudos</legend>
        <Campo rotulo="Horas disponíveis por dia *" name="horas_por_dia" type="number" inputMode="decimal" step="0.5" min="0.5" max="16" required defaultValue={valores.horas_por_dia ?? 2} erro={e.horas_por_dia} />
        <div className="flex flex-col gap-1">
          <label htmlFor="campo-horario" className="text-sm font-medium text-slate-800">Horário preferencial</label>
          <select id="campo-horario" name="horario_preferencial" defaultValue={valores.horario_preferencial ?? ""} className={classeSelect}>
            <option value="">Sem preferência</option>
            {HORARIOS.map((h) => <option key={h.valor} value={h.valor}>{h.rotulo}</option>)}
          </select>
        </div>
        <fieldset className="sm:col-span-2" aria-describedby={e.dias_semana ? "erro-dias" : undefined}>
          <legend className="mb-2 text-sm font-medium text-slate-800">Dias da semana disponíveis *</legend>
          <div className="flex flex-wrap gap-2">
            {DIAS.map((d) => (
              <label key={d.valor} className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm has-[:checked]:border-indigo-600 has-[:checked]:bg-indigo-50">
                <input type="checkbox" name="dias_semana" value={d.valor} defaultChecked={dias.includes(d.valor)} className="h-4 w-4" />
                {d.rotulo}
              </label>
            ))}
          </div>
          {e.dias_semana && <p id="erro-dias" role="alert" className="mt-1 text-sm text-red-700">{e.dias_semana}</p>}
        </fieldset>
        <div className="flex flex-col gap-1">
          <label htmlFor="campo-nivel" className="text-sm font-medium text-slate-800">Nível de conhecimento inicial *</label>
          <select id="campo-nivel" name="nivel_inicial" defaultValue={valores.nivel_inicial ?? "iniciante"} className={classeSelect}>
            {NIVEIS.map((n) => <option key={n.valor} value={n.valor}>{n.rotulo}</option>)}
          </select>
        </div>
        <Campo rotulo="Data de início do treinamento *" name="data_inicio" type="date" required defaultValue={valores.data_inicio ?? hoje} erro={e.data_inicio} />
        <label className="flex items-center gap-2 text-sm text-slate-800 sm:col-span-2">
          <input type="checkbox" name="ja_estudou" defaultChecked={valores.ja_estudou} className="h-4 w-4" />
          Já estudei antes para este concurso
        </label>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <BotaoEnviar>{concursoId ? "Salvar alterações" : "Cadastrar concurso"}</BotaoEnviar>
        <Link href={concursoId ? `/concursos/${concursoId}` : "/painel"} className="text-indigo-700 underline">Cancelar</Link>
      </div>
    </form>
  );
}
