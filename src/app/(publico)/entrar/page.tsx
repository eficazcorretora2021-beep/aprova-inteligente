import type { Metadata } from "next";
import { FormularioEntrar } from "./formulario-entrar";

export const metadata: Metadata = { title: "Entrar | Aprova Inteligente" };

export default async function PaginaEntrar({ searchParams }: PageProps<"/entrar">) {
  const p = await searchParams;
  const proximo = typeof p.proximo === "string" ? p.proximo : undefined;
  return <FormularioEntrar proximo={proximo} erroLink={p.erro === "link_invalido"} />;
}
