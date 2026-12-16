"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Aviso } from "@/components/formulario";
import { finalizarBateria, gerarExplicacaoAssunto, iniciarRecuperacao, montarBateria, reportarQuestao } from "@/lib/questoes/acoes";

const botaoPrincipal = "rounded-lg bg-indigo-700 px-4 py-2.5 font-semibold text-white hover:bg-indigo-800 disabled:opacity-60";
const botaoSecundario = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60";

/** Hook simples: executa uma ação do servidor, mostra a mensagem e atualiza a página. */
function useAcao() {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const executar = (fn: () => Promise<{ ok: boolean; mensagem: string }>, depois?: (r: { ok: boolean; mensagem: string }) => void) =>
    iniciar(async () => {
      const r = await fn();
      setMsg({ ok: r.ok, texto: r.mensagem });
      if (depois) depois(r);
      else router.refresh();
    });
  return { pendente, msg, executar, router };
}

export function BotaoMontarBateria({ atividadeId, parcial, tamanho = 10 }: { atividadeId: string; parcial: boolean; tamanho?: number }) {
  const { pendente, msg, executar } = useAcao();
  return (
    <div className="flex flex-col gap-2">
      <button type="button" className={`self-start ${botaoPrincipal}`} disabled={pendente} onClick={() => executar(() => montarBateria(atividadeId))}>
        {pendente ? "Preparando as questões… (pode levar alguns segundos)" : parcial ? "Tentar completar a bateria" : `Começar ${tamanho === 10 ? "a bateria de 10 questões" : `as ${tamanho} questões de revisão`}`}
      </button>
      {msg && !msg.ok && <Aviso tipo="erro">{msg.texto}</Aviso>}
      {msg && msg.ok && msg.texto !== "Bateria pronta." && <Aviso tipo="info">{msg.texto}</Aviso>}
    </div>
  );
}

export function BotaoExplicacaoAssunto({ atividadeId }: { atividadeId: string }) {
  const { pendente, msg, executar } = useAcao();
  return (
    <div className="flex flex-col gap-2">
      <button type="button" className={`self-start ${botaoSecundario}`} disabled={pendente} onClick={() => executar(() => gerarExplicacaoAssunto(atividadeId))}>
        {pendente ? "O professor está preparando a explicação…" : "Ver explicação do assunto (professor)"}
      </button>
      {msg && !msg.ok && <Aviso tipo="erro">{msg.texto}</Aviso>}
    </div>
  );
}

export function BotaoFinalizar({ atividadeId, completa }: { atividadeId: string; completa: boolean }) {
  const { pendente, msg, executar } = useAcao();
  return (
    <div className="flex flex-col gap-2">
      <button type="button" className={`self-start ${completa ? botaoPrincipal : botaoSecundario}`} disabled={pendente} onClick={() => executar(() => finalizarBateria(atividadeId))}>
        {pendente ? "Finalizando…" : completa ? "Finalizar bateria e ver o resultado" : "Encerrar com as questões que respondi"}
      </button>
      {msg && !msg.ok && <Aviso tipo="erro">{msg.texto}</Aviso>}
    </div>
  );
}

export function BotaoRecuperacao({ atividadeId, concursoId }: { atividadeId: string; concursoId: string }) {
  const { pendente, msg, executar, router } = useAcao();
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        className={`self-start ${botaoPrincipal}`}
        disabled={pendente}
        onClick={() =>
          executar(
            () => iniciarRecuperacao(atividadeId),
            (r) => {
              const novo = (r as { novaAtividadeId?: string }).novaAtividadeId;
              if (r.ok && novo) router.push(`/concursos/${concursoId}/atividades/${novo}`);
            },
          )
        }
      >
        {pendente ? "Preparando a recuperação…" : "Fazer a recuperação deste assunto"}
      </button>
      {msg && <Aviso tipo={msg.ok ? "info" : "erro"}>{msg.texto}</Aviso>}
    </div>
  );
}

export function BotaoReportar({ questaoId }: { questaoId: string }) {
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const { pendente, msg, executar } = useAcao();
  if (msg?.ok) return <p className="text-xs text-slate-600">{msg.texto}</p>;
  if (!aberto)
    return (
      <button type="button" className="self-start text-xs text-slate-600 underline" onClick={() => setAberto(true)}>
        Reportar erro nesta questão
      </button>
    );
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        executar(() => reportarQuestao(questaoId, motivo), () => undefined);
      }}
    >
      <label className="text-xs text-slate-700" htmlFor={`motivo-${questaoId}`}>O que está errado? (opcional)</label>
      <textarea id={`motivo-${questaoId}`} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} className="rounded-lg border border-slate-300 p-2 text-sm" rows={2} />
      <div className="flex gap-2">
        <button type="submit" disabled={pendente} className={botaoSecundario}>Enviar</button>
        <button type="button" className="text-sm text-slate-600 underline" onClick={() => setAberto(false)}>Cancelar</button>
      </div>
      {msg && !msg.ok && <Aviso tipo="erro">{msg.texto}</Aviso>}
    </form>
  );
}
