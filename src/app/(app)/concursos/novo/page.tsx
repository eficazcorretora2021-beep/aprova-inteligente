import type { Metadata } from "next";
import { FormularioConcurso } from "@/components/concursos/formulario-concurso";
import { BuscaAutomatica } from "@/components/provas/busca-automatica";
import { hojeBrasil } from "@/lib/datas";

export const metadata: Metadata = { title: "Cadastrar concurso | Aprova Inteligente" };

// Baixar e organizar uma prova com IA (ação desta página) pode passar de 1 minuto
export const maxDuration = 300;

export default function NovoConcurso() {
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold text-slate-900">Cadastrar concurso</h1>
      <div className="rounded-2xl border border-indigo-200 bg-white p-5">
        <h2 className="mb-1 text-lg font-semibold text-slate-900">Só com o nome</h2>
        <p className="mb-3 text-sm text-slate-600">
          Escreva o nome do concurso, com ou sem edital aberto. Você escolhe nível médio ou superior e vê os cargos. Achamos o último concurso e os anteriores, baixamos as provas e os gabaritos e montamos seu simulado.
        </p>
        <BuscaAutomatica concurso={null} />
      </div>
      <h2 className="text-lg font-semibold text-slate-900">Ou preencha os dados</h2>
      <p className="text-slate-600">Campos com * são obrigatórios. Não sabe o cargo? Use a busca só com o nome, acima. Depois de salvar, você poderá enviar o edital em PDF.</p>
      <FormularioConcurso concursoId={null} valores={{}} hoje={hojeBrasil()} />
    </section>
  );
}
