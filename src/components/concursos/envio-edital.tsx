"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { criarClienteNavegador } from "@/lib/supabase/cliente";
import { processarEdital } from "@/lib/concursos/acoes";
import { Aviso } from "@/components/formulario";

const MAX = 20 * 1024 * 1024;

async function sha256(arquivo: File) {
  const hash = await crypto.subtle.digest("SHA-256", await arquivo.arrayBuffer());
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Quando o concurso já tem edital lido, pergunta antes se o novo arquivo é deste mesmo concurso:
 * o edital de outro concurso enviado aqui trocaria a data da prova e as disciplinas deste.
 */
export function EnvioEdital({ concursoId, userId, nomeConcurso, temEdital }: { concursoId: string; userId: string; nomeConcurso: string; temEdital: boolean }) {
  const router = useRouter();
  const entrada = useRef<HTMLInputElement>(null);
  const [etapa, setEtapa] = useState<"livre" | "enviando" | "lendo">("livre");
  const [mesmoConcurso, setMesmoConcurso] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "erro" | "sucesso"; texto: string } | null>(null);

  async function enviar() {
    const arquivo = entrada.current?.files?.[0];
    setAviso(null);
    if (!arquivo) return setAviso({ tipo: "erro", texto: "Escolha o arquivo PDF do edital." });
    if (arquivo.type && arquivo.type !== "application/pdf" && !arquivo.name.toLowerCase().endsWith(".pdf"))
      return setAviso({ tipo: "erro", texto: "O arquivo precisa ser um PDF." });
    if (arquivo.size > MAX) return setAviso({ tipo: "erro", texto: "O arquivo passa de 20 MB." });
    if (arquivo.size === 0) return setAviso({ tipo: "erro", texto: "O arquivo está vazio." });

    try {
      setEtapa("enviando");
      const hash = await sha256(arquivo);
      const supabase = criarClienteNavegador();
      const { error } = await supabase.storage
        .from("editais")
        .upload(`${userId}/${concursoId}/${hash}.pdf`, arquivo, { contentType: "application/pdf" });
      // O nome do arquivo é o hash do conteúdo: se já existe, é o mesmo arquivo.
      const jaExiste = error && /exist|duplicate/i.test(error.message);
      if (error && !jaExiste) {
        setEtapa("livre");
        return setAviso({ tipo: "erro", texto: "Não foi possível enviar o arquivo. Verifique se é um PDF de até 20 MB." });
      }
      setEtapa("lendo");
      const r = await processarEdital(concursoId, hash, arquivo.name);
      setEtapa("livre");
      setAviso({ tipo: r.ok ? "sucesso" : "erro", texto: r.mensagem });
      if (r.ok) router.push(`/concursos/${concursoId}/conteudo`);
      else router.refresh();
    } catch {
      setEtapa("livre");
      setAviso({ tipo: "erro", texto: "A conexão falhou durante o envio. Tente novamente." });
    }
  }

  if (temEdital && !mesmoConcurso)
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm font-medium text-slate-800">Quer enviar outro edital? De qual concurso ele é?</p>
        <div className="flex flex-wrap gap-2">
          <Link href="/concursos/novo" className="rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800">É de outro concurso</Link>
          <button type="button" onClick={() => setMesmoConcurso(true)} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50">
            É deste mesmo concurso
          </button>
        </div>
        <p className="text-sm text-slate-600">Cada concurso guarda o próprio edital. Ao cadastrar outro, o {nomeConcurso} continua como está.</p>
      </div>
    );

  return (
    <div className="flex flex-col gap-3">
      <label htmlFor="arquivo-edital" className="text-sm font-medium text-slate-800">Arquivo do edital (PDF, até 20 MB)</label>
      <input
        id="arquivo-edital"
        ref={entrada}
        type="file"
        accept="application/pdf,.pdf"
        disabled={etapa !== "livre"}
        className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-4 file:py-2 file:font-semibold file:text-indigo-800"
      />
      <button
        type="button"
        onClick={enviar}
        disabled={etapa !== "livre"}
        className="self-start rounded-lg bg-indigo-700 px-4 py-2.5 font-semibold text-white hover:bg-indigo-800 disabled:opacity-60"
      >
        {etapa === "enviando" ? "Enviando…" : etapa === "lendo" ? "Lendo o edital…" : "Enviar e ler edital"}
      </button>
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
    </div>
  );
}
