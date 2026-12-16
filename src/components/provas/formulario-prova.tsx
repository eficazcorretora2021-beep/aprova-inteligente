"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { processarArquivoProva, salvarProva, type EstadoProva } from "@/lib/provas/acoes";
import { enviarPdf, sha256Arquivo, validarPdfNavegador } from "@/lib/arquivos-navegador";
import { Aviso, Campo } from "@/components/formulario";

export type ValoresProva = Partial<{
  nome: string | null; ano: number | null; banca_nome: string | null; orgao: string | null; cargo: string | null;
  link: string | null; mesmo_cargo: boolean; mesmo_orgao: boolean; mesma_area: boolean;
}>;

const ARQUIVOS = [
  { tipo: "prova", rotulo: "Caderno de questões (PDF)" },
  { tipo: "gabarito_preliminar", rotulo: "Gabarito preliminar (PDF, opcional)" },
  { tipo: "gabarito_definitivo", rotulo: "Gabarito definitivo (PDF, opcional)" },
] as const;

export function FormularioProva({
  concursoId,
  userId,
  cpId,
  valores,
  rotuloBotao,
}: {
  concursoId: string;
  userId: string;
  cpId: string | null;
  valores: ValoresProva;
  rotuloBotao: string;
}) {
  const router = useRouter();
  const [estado, setEstado] = useState<EstadoProva>({});
  const [mensagens, setMensagens] = useState<{ tipo: "erro" | "sucesso"; texto: string }[]>([]);
  const [ocupado, setOcupado] = useState<string | null>(null);

  async function enviar(form: FormData) {
    setMensagens([]);
    const arquivos = ARQUIVOS.map((a) => ({ ...a, arquivo: form.get(a.tipo) as File | null })).filter((a) => a.arquivo && a.arquivo.size > 0);
    for (const a of arquivos) {
      const erro = validarPdfNavegador(a.arquivo!);
      if (erro) return setMensagens([{ tipo: "erro", texto: `${a.rotulo}: ${erro}` }]);
    }
    ARQUIVOS.forEach((a) => form.delete(a.tipo));

    setOcupado("Salvando dados da prova…");
    const r = await salvarProva(concursoId, cpId, form);
    setEstado(r);
    if (!r.cpId) return setOcupado(null);

    const saida: { tipo: "erro" | "sucesso"; texto: string }[] = [{ tipo: "sucesso", texto: "Dados da prova salvos." }];
    // A prova vem antes dos gabaritos, para o gabarito ser aplicado às questões
    for (const a of arquivos) {
      setOcupado(`Enviando e lendo: ${a.rotulo}…`);
      try {
        const sha = await sha256Arquivo(a.arquivo!);
        const erro = await enviarPdf("provas", `${userId}/${r.cpId}/${a.tipo}-${sha}.pdf`, a.arquivo!);
        if (erro) {
          saida.push({ tipo: "erro", texto: `${a.rotulo}: ${erro}` });
          continue;
        }
        const res = await processarArquivoProva(r.cpId, a.tipo, sha, a.arquivo!.name);
        saida.push({ tipo: res.ok ? "sucesso" : "erro", texto: `${a.rotulo}: ${res.mensagem}` });
      } catch {
        saida.push({ tipo: "erro", texto: `${a.rotulo}: a conexão falhou. Tente novamente.` });
      }
    }
    setOcupado(null);
    setMensagens(saida);
    router.refresh();
  }

  const e = estado.erros ?? {};
  return (
    <form action={enviar} className="flex flex-col gap-4" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Campo rotulo="Nome da prova *" name="nome" defaultValue={valores.nome ?? ""} erro={e.nome} placeholder="Ex.: Prefeitura de X 2024 – Auxiliar Administrativo" />
        </div>
        <Campo rotulo="Ano" name="ano" inputMode="numeric" defaultValue={valores.ano ?? ""} erro={e.ano} />
        <Campo rotulo="Banca" name="banca_nome" defaultValue={valores.banca_nome ?? ""} erro={e.banca_nome} />
        <Campo rotulo="Órgão" name="orgao" defaultValue={valores.orgao ?? ""} erro={e.orgao} />
        <Campo rotulo="Cargo" name="cargo" defaultValue={valores.cargo ?? ""} erro={e.cargo} />
        <div className="sm:col-span-2">
          <Campo rotulo="Link de origem" name="link" type="url" defaultValue={valores.link ?? ""} erro={e.link} placeholder="https://" />
        </div>
      </div>
      <fieldset className="flex flex-col gap-2 text-sm text-slate-800">
        <legend className="mb-1 font-medium">Em relação ao seu concurso, esta prova é:</legend>
        <label className="flex items-center gap-2"><input type="checkbox" name="mesmo_cargo" defaultChecked={valores.mesmo_cargo} className="h-4 w-4" /> Do mesmo cargo (ou equivalente)</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="mesmo_orgao" defaultChecked={valores.mesmo_orgao} className="h-4 w-4" /> Do mesmo órgão</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="mesma_area" defaultChecked={valores.mesma_area} className="h-4 w-4" /> Da mesma área</label>
      </fieldset>
      <div className="grid gap-3">
        {ARQUIVOS.map((a) => (
          <label key={a.tipo} className="flex flex-col gap-1 text-sm font-medium text-slate-800">
            {a.rotulo}
            <input type="file" name={a.tipo} accept="application/pdf,.pdf" className="text-sm font-normal file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-1.5 file:font-semibold file:text-indigo-800" />
          </label>
        ))}
      </div>
      {estado.mensagem && !estado.cpId && <Aviso tipo="erro">{estado.mensagem}</Aviso>}
      {mensagens.map((m, i) => <Aviso key={i} tipo={m.tipo}>{m.texto}</Aviso>)}
      <button type="submit" disabled={Boolean(ocupado)} className="self-start rounded-lg bg-indigo-700 px-4 py-2.5 font-semibold text-white hover:bg-indigo-800 disabled:opacity-60">
        {ocupado ?? rotuloBotao}
      </button>
    </form>
  );
}
