"use server";

import { redirect } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";
import { apagarArquivosDoUsuario } from "@/lib/arquivos-servidor";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { urlDoSite } from "@/lib/env";
import { destinoSeguro } from "@/lib/rotas";
import {
  errosDoZod,
  esquemaCadastro,
  esquemaEntrar,
  esquemaExcluirConta,
  esquemaNovaSenha,
  esquemaRecuperar,
  traduzirErroAuth,
  type ErrosCampo,
} from "./validacao";

export type EstadoFormulario = {
  erros?: ErrosCampo;
  mensagem?: string;
  sucesso?: boolean;
  valores?: Record<string, string>;
};

function dados(form: FormData) {
  return Object.fromEntries(
    [...form.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]),
  ) as Record<string, string>;
}

export async function cadastrar(_: EstadoFormulario, form: FormData): Promise<EstadoFormulario> {
  const bruto = dados(form);
  const r = esquemaCadastro.safeParse(bruto);
  const valores = { nome: bruto.nome ?? "", email: bruto.email ?? "" };
  if (!r.success) return { erros: errosDoZod(r.error), valores };

  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.auth.signUp({
    email: r.data.email,
    password: r.data.senha,
    options: {
      data: { nome: r.data.nome },
      emailRedirectTo: `${urlDoSite()}/auth/confirmar?proximo=/painel`,
    },
  });
  if (error) return { mensagem: traduzirErroAuth(error.message, error.code), valores };

  // Registra o aceite dos termos quando a sessão já existe (confirmação desligada).
  if (data.session && data.user) {
    await supabase.from("perfis").update({ aceitou_termos_em: new Date().toISOString() }).eq("id", data.user.id);
    redirect("/painel");
  }
  // Resposta idêntica exista ou não o e-mail (não revela contas cadastradas).
  return {
    sucesso: true,
    mensagem: "Cadastro recebido. Enviamos um link de confirmação para o seu e-mail.",
  };
}

export async function entrar(_: EstadoFormulario, form: FormData): Promise<EstadoFormulario> {
  const bruto = dados(form);
  const r = esquemaEntrar.safeParse(bruto);
  const valores = { email: bruto.email ?? "" };
  if (!r.success) return { erros: errosDoZod(r.error), valores };

  const supabase = await criarClienteServidor();
  const { error } = await supabase.auth.signInWithPassword({ email: r.data.email, password: r.data.senha });
  if (error) return { mensagem: traduzirErroAuth(error.message, error.code), valores };

  redirect(destinoSeguro(bruto.proximo));
}

export async function recuperarSenha(_: EstadoFormulario, form: FormData): Promise<EstadoFormulario> {
  const r = esquemaRecuperar.safeParse(dados(form));
  if (!r.success) return { erros: errosDoZod(r.error) };

  const supabase = await criarClienteServidor();
  const { error } = await supabase.auth.resetPasswordForEmail(r.data.email, {
    redirectTo: `${urlDoSite()}/auth/confirmar?proximo=/conta/nova-senha`,
  });
  if (error && (error.code === "over_email_send_rate_limit" || error.code === "over_request_rate_limit")) {
    return { mensagem: traduzirErroAuth(error.message, error.code) };
  }
  return {
    sucesso: true,
    mensagem: "Se houver uma conta com esse e-mail, você receberá um link para criar uma nova senha.",
  };
}

export async function definirNovaSenha(_: EstadoFormulario, form: FormData): Promise<EstadoFormulario> {
  const r = esquemaNovaSenha.safeParse(dados(form));
  if (!r.success) return { erros: errosDoZod(r.error) };

  const supabase = await criarClienteServidor();
  const { error } = await supabase.auth.updateUser({ password: r.data.senha });
  if (error) return { mensagem: traduzirErroAuth(error.message, error.code) };
  await supabase.from("registro_operacoes").insert({ acao: "senha_alterada" });
  return { sucesso: true, mensagem: "Senha alterada com sucesso." };
}

export async function sair() {
  const supabase = await criarClienteServidor();
  await supabase.auth.signOut();
  redirect("/entrar");
}

export async function excluirConta(_: EstadoFormulario, form: FormData): Promise<EstadoFormulario> {
  const r = esquemaExcluirConta.safeParse(dados(form));
  if (!r.success) return { erros: errosDoZod(r.error) };

  const supabase = await criarClienteServidor();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/entrar");

  const admin = criarClienteAdmin();
  // Arquivos do usuário (editais, provas, áudios), inclusive dentro das subpastas.
  // Se algum arquivo não puder ser apagado, a conta não é excluída (nada fica órfão).
  try {
    await apagarArquivosDoUsuario(admin, userId);
  } catch {
    return { mensagem: "Não foi possível excluir seus arquivos agora. Tente novamente." };
  }
  // Apagar o usuário apaga em cascata todos os dados dele no banco.
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) return { mensagem: "Não foi possível excluir a conta agora. Tente novamente." };

  await supabase.auth.signOut();
  redirect("/?conta=excluida");
}
