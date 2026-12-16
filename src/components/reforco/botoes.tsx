"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Aviso } from "@/components/formulario";
import {
  agendarAula, avaliarAula, descartarAula, gerarAudio, gerarMapaMental, marcarAulaAssistida, questoesDepoisDaAula, recomendarAulas,
} from "@/lib/reforco/acoes";

const principal = "rounded-lg bg-indigo-700 px-4 py-2.5 font-semibold text-white hover:bg-indigo-800 disabled:opacity-60";
const secundario = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60";

function useAcao() {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const executar = (fn: () => Promise<{ ok: boolean; mensagem: string }>) =>
    iniciar(async () => {
      const r = await fn();
      setMsg({ ok: r.ok, texto: r.mensagem });
      router.refresh();
    });
  return { pendente, msg, executar, router, iniciar, setMsg };
}

const Mensagem = ({ msg }: { msg: { ok: boolean; texto: string } | null }) => (msg ? <Aviso tipo={msg.ok ? "info" : "erro"}>{msg.texto}</Aviso> : null);

function BotaoSimples({ rotulo, pendenteTexto, fn, estilo = principal }: { rotulo: string; pendenteTexto: string; fn: () => Promise<{ ok: boolean; mensagem: string }>; estilo?: string }) {
  const { pendente, msg, executar } = useAcao();
  return (
    <div className="flex flex-col gap-2">
      <button type="button" className={`self-start ${estilo}`} disabled={pendente} onClick={() => executar(fn)}>
        {pendente ? pendenteTexto : rotulo}
      </button>
      <Mensagem msg={msg} />
    </div>
  );
}

export const BotaoRecomendar = ({ assuntoId, mais }: { assuntoId: string; mais: boolean }) => (
  <BotaoSimples rotulo={mais ? "Procurar mais aulas" : "Procurar aulas gratuitas no YouTube"} pendenteTexto="Pesquisando no YouTube…" fn={() => recomendarAulas(assuntoId)} estilo={mais ? secundario : principal} />
);
export const BotaoMapa = ({ assuntoId, existe }: { assuntoId: string; existe: boolean }) => (
  <BotaoSimples rotulo={existe ? "Gerar novo mapa com meus erros recentes" : "Gerar mapa mental dos meus erros"} pendenteTexto="Montando o mapa mental…" fn={() => gerarMapaMental(assuntoId)} estilo={existe ? secundario : principal} />
);
export const BotaoAudio = ({ assuntoId, existe }: { assuntoId: string; existe: boolean }) => (
  <BotaoSimples rotulo={existe ? "Gerar novo áudio" : "Gerar áudio: professor e aluno"} pendenteTexto="Gerando o áudio (pode levar até 1 minuto)…" fn={() => gerarAudio(assuntoId)} estilo={existe ? secundario : principal} />
);

const NOTAS = [[1, "Não ajudou"], [3, "Ajudou um pouco"], [5, "Ajudou muito"]] as const;

/** Ações de uma aula recomendada: plano, assistida (só pela própria pessoa), nota, 10 questões, descartar. */
export function AcoesAula({ recId, status, noPlano, nota, temBateria, concursoId, atividadeQuestoes }: {
  recId: string; status: string; noPlano: boolean; nota: number | null; temBateria: boolean; concursoId: string; atividadeQuestoes: string | null;
}) {
  const { pendente, msg, executar, router, iniciar, setMsg } = useAcao();
  const [utilidade, setUtilidade] = useState<number | null>(null);
  if (status === "descartada") return <p className="text-xs text-slate-500">Aula descartada.</p>;
  return (
    <div className="flex flex-col gap-2">
      {status !== "assistida" ? (
        <>
          <fieldset className="flex flex-wrap items-center gap-2 text-sm">
            <legend className="mb-1 text-slate-600">Depois de assistir, a aula ajudou? (opcional)</legend>
            {NOTAS.map(([v, r]) => (
              <label key={v} className="flex items-center gap-1 rounded-full border border-slate-300 px-3 py-1">
                <input type="radio" name={`util-${recId}`} checked={utilidade === v} onChange={() => setUtilidade(v)} /> {r}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pendente} className={principal} onClick={() => executar(() => marcarAulaAssistida(recId, utilidade))}>Já assisti a esta aula</button>
            {!noPlano && <button type="button" disabled={pendente} className={secundario} onClick={() => executar(() => agendarAula(recId))}>Colocar no plano de hoje</button>}
            <button type="button" disabled={pendente} className={secundario} onClick={() => executar(() => descartarAula(recId))}>Não quero esta aula</button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {temBateria && atividadeQuestoes ? (
            <a href={`/concursos/${concursoId}/atividades/${atividadeQuestoes}`} className={principal}>Ver as 10 questões depois da aula</a>
          ) : (
            <button
              type="button"
              disabled={pendente}
              className={principal}
              onClick={() =>
                iniciar(async () => {
                  const r = await questoesDepoisDaAula(recId);
                  setMsg({ ok: r.ok, texto: r.mensagem });
                  if (r.ok && r.atividadeId) router.push(`/concursos/${r.concursoId}/atividades/${r.atividadeId}`);
                })
              }
            >
              Fazer 10 questões deste assunto
            </button>
          )}
          {!nota && (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              A aula ajudou?
              <select className="rounded-md border border-slate-300 px-2 py-1" defaultValue="" onChange={(e) => e.target.value && executar(() => avaliarAula(recId, Number(e.target.value)))}>
                <option value="">Escolha</option>
                {NOTAS.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
              </select>
            </label>
          )}
        </div>
      )}
      <Mensagem msg={msg} />
    </div>
  );
}

/** Player do YouTube só quando a pessoa pede (o player envia dados ao YouTube ao carregar). */
export function PlayerYoutube({ videoId, titulo }: { videoId: string; titulo: string }) {
  const [aberto, setAberto] = useState(false);
  if (!aberto)
    return (
      <button type="button" className={`self-start ${secundario}`} onClick={() => setAberto(true)}>
        Assistir aqui
      </button>
    );
  return (
    <div className="aspect-video w-full overflow-hidden rounded-lg bg-black">
      <iframe
        className="h-full w-full"
        src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}`}
        title={titulo}
        allow="encrypted-media; picture-in-picture; fullscreen"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
      />
    </div>
  );
}
