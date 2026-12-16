import type { Metadata } from "next";
import { FormularioCadastro } from "./formulario-cadastro";

export const metadata: Metadata = { title: "Criar conta | Aprova Inteligente" };

export default function PaginaCadastrar() {
  return <FormularioCadastro />;
}
