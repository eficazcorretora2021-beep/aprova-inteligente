import type { Metadata } from "next";
import { FormularioConcurso } from "@/components/concursos/formulario-concurso";
import { hojeBrasil } from "@/lib/datas";

export const metadata: Metadata = { title: "Cadastrar concurso | Aprova Inteligente" };

export default function NovoConcurso() {
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold text-slate-900">Cadastrar concurso</h1>
      <p className="text-slate-600">Campos com * são obrigatórios. Depois de salvar, você poderá enviar o edital em PDF.</p>
      <FormularioConcurso concursoId={null} valores={{}} hoje={hojeBrasil()} />
    </section>
  );
}
