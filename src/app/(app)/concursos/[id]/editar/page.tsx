import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FormularioConcurso } from "@/components/concursos/formulario-concurso";
import { criarClienteServidor } from "@/lib/supabase/server";
import { exigirUsuario } from "@/lib/auth/sessao";
import { hojeBrasil } from "@/lib/datas";

export const metadata: Metadata = { title: "Editar concurso | Aprova Inteligente" };

export default async function EditarConcurso({ params }: PageProps<"/concursos/[id]/editar">) {
  await exigirUsuario();
  const { id } = await params;
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("concursos").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold text-slate-900">Editar concurso</h1>
      <p className="text-slate-600">Alterar a data da prova ou a disponibilidade não apaga seu histórico.</p>
      <FormularioConcurso concursoId={id} valores={data} hoje={hojeBrasil()} />
    </section>
  );
}
