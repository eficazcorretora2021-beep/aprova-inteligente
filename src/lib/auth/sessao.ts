import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";

export type UsuarioAtual = { id: string; email: string; nome: string };

/**
 * Camada de acesso: toda página protegida chama esta função. Não depende
 * apenas do proxy — a verificação é refeita no servidor a cada requisição.
 */
export const exigirUsuario = cache(async (): Promise<UsuarioAtual> => {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) redirect("/entrar");

  const { data: perfil } = await supabase.from("perfis").select("nome").eq("id", claims.sub).maybeSingle();
  return { id: claims.sub, email: String(claims.email ?? ""), nome: perfil?.nome || "candidato(a)" };
});
