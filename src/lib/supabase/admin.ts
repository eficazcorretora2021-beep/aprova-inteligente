import "server-only";
import { createClient } from "@supabase/supabase-js";
import { envPublico } from "@/lib/env";

/**
 * Cliente com a chave secreta (ignora RLS). Uso restrito ao servidor e a
 * operações administrativas explícitas, como excluir a própria conta.
 */
export function criarClienteAdmin() {
  const { url } = envPublico();
  const segredo = process.env.SUPABASE_SECRET_KEY;
  if (!segredo) {
    throw new Error("Configuração ausente: SUPABASE_SECRET_KEY (somente no servidor).");
  }
  return createClient(url, segredo, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
