import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import type { Page } from "@playwright/test";

config({ path: ".env.local", quiet: true });
export const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

export async function novoUsuario(nome = "Candidata") {
  const email = `e2e-${randomUUID().slice(0, 8)}@exemplo.test`;
  const senha = "senhaForte123";
  const { data, error } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome } });
  if (error) throw error;
  return { id: data.user.id, email, senha };
}

export async function removerUsuario(id: string) {
  await admin.auth.admin.deleteUser(id);
}

export async function entrar(page: Page, email: string, senha: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/painel$/);
}

/** Cria um concurso com disciplinas e assuntos já cadastrados (atalho para testes da Etapa 4). */
export async function concursoComConteudo(userId: string, extra: Record<string, unknown> = {}) {
  const { data: c, error } = await admin
    .from("concursos")
    .insert({ user_id: userId, nome: "Prefeitura de Cidade Exemplo", cargo: "Auxiliar Administrativo", orgao: "Prefeitura de Cidade Exemplo", banca_nome: "AOCP", horas_por_dia: 3, dias_semana: [0, 1, 2, 3, 4, 5, 6], ...extra })
    .select()
    .single();
  if (error) throw error;
  const estrutura: [string, string, number, string[]][] = [
    ["Língua Portuguesa", "lingua portuguesa", 2, ["Compreensão e interpretação de textos", "Emprego do sinal indicativo de crase", "Concordância verbal e nominal"]],
    ["Matemática", "matematica", 1, ["Porcentagem", "Regra de três simples e composta", "Frações e números decimais"]],
    ["Noções de Informática", "nocoes de informatica", 1, ["Segurança da informação: vírus, backup e senhas", "Editores de texto e planilhas"]],
  ];
  for (const [i, [nome, chave, peso, assuntos]] of estrutura.entries()) {
    const { data: d, error: e1 } = await admin.from("disciplinas").insert({ user_id: userId, concurso_id: c.id, nome, chave, peso, ordem: i }).select().single();
    if (e1) throw e1;
    const { error: e2 } = await admin
      .from("assuntos")
      .insert(assuntos.map((a, j) => ({ user_id: userId, disciplina_id: d.id, nome: a, chave: a.toLowerCase(), ordem: j })));
    if (e2) throw e2;
  }
  return c.id as string;
}

/** Data AAAA-MM-DD daqui a n dias (fuso de Brasília). */
export function daquiA(n: number) {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const d = new Date(`${hoje}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
