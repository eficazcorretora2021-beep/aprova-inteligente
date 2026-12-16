import { notFound } from "next/navigation";
import { z } from "zod";
import { criarClienteServidor } from "@/lib/supabase/server";
import { NavegacaoConcurso } from "@/components/concursos/navegacao";

export default async function LayoutConcurso({ children, params }: LayoutProps<"/concursos/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  // RLS: só encontra o concurso se for da pessoa logada
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("concursos").select("id").eq("id", id).maybeSingle();
  if (!data) notFound();
  return (
    <>
      <NavegacaoConcurso concursoId={id} />
      {children}
    </>
  );
}
