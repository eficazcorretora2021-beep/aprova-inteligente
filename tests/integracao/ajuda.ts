import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { randomUUID } from "node:crypto";

config({ path: ".env.local", quiet: true });

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const PUB = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const SEC = process.env.SUPABASE_SECRET_KEY!;

if (!URL?.includes("127.0.0.1") && !URL?.includes("localhost")) {
  // Proteção: testes de integração nunca rodam contra banco real.
  throw new Error("Testes de integração só podem rodar no Supabase local.");
}

const opcoes = { auth: { autoRefreshToken: false, persistSession: false } };

export const admin = createClient(URL, SEC, opcoes);
export const anonimo = () => createClient(URL, PUB, opcoes);

export type Usuario = { id: string; email: string; senha: string; cliente: SupabaseClient };

export async function criarUsuario(nome = "Teste"): Promise<Usuario> {
  const email = `teste-${randomUUID()}@exemplo.test`;
  const senha = "senhaTeste123";
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true,
    user_metadata: { nome },
  });
  if (error) throw error;
  return { id: data.user.id, email, senha, cliente: await entrar(email, senha) };
}

export async function entrar(email: string, senha: string) {
  const c = createClient(URL, PUB, opcoes);
  const { error } = await c.auth.signInWithPassword({ email, password: senha });
  if (error) throw error;
  return c;
}

export async function removerUsuario(id: string) {
  await admin.auth.admin.deleteUser(id);
}

export const concursoExemplo = (extra: Record<string, unknown> = {}) => ({
  nome: "Concurso Exemplo",
  cargo: "Técnico Administrativo",
  horas_por_dia: 3,
  dias_semana: [1, 2, 3, 4, 5],
  ...extra,
});
