import { notFound } from "next/navigation";
import { z } from "zod";
import { criarClienteServidor } from "@/lib/supabase/server";
import { NavegacaoConcurso } from "@/components/concursos/navegacao";
import { TrocaConcurso } from "@/components/concursos/troca-concurso";

export default async function LayoutConcurso({ children, params }: LayoutProps<"/concursos/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  // RLS: só vêm os concursos da pessoa logada
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("concursos").select("id, nome").order("created_at", { ascending: false });
  const atual = data?.find((c) => c.id === id);
  if (!atual) notFound();
  return (
    <>
      <TrocaConcurso key={id} atual={atual} outros={data!.filter((c) => c.id !== id)} />
      <NavegacaoConcurso concursoId={id} />
      {children}
    </>
  );
}
