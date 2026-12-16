import { z } from "zod";

export const SENHA_MIN = 8;

const email = z
  .string({ error: "Informe o e-mail." })
  .trim()
  .toLowerCase()
  .max(254, "E-mail muito longo.")
  .pipe(z.email({ error: "E-mail inválido." }));

const senha = z
  .string({ error: "Informe a senha." })
  .min(SENHA_MIN, `A senha precisa ter pelo menos ${SENHA_MIN} caracteres.`)
  .max(72, "A senha pode ter no máximo 72 caracteres.")
  .regex(/[A-Za-z]/, "A senha precisa ter pelo menos uma letra.")
  .regex(/[0-9]/, "A senha precisa ter pelo menos um número.");

export const esquemaCadastro = z
  .object({
    nome: z.string().trim().min(2, "Informe seu nome.").max(120, "Nome muito longo."),
    email,
    senha,
    confirmacao: z.string(),
    aceite: z.literal("on", { error: "É preciso aceitar os termos de uso e a política de privacidade." }),
  })
  .refine((d) => d.senha === d.confirmacao, { path: ["confirmacao"], message: "As senhas não conferem." });

export const esquemaEntrar = z.object({
  email,
  senha: z.string().min(1, "Informe a senha.").max(72),
});

export const esquemaRecuperar = z.object({ email });

export const esquemaNovaSenha = z
  .object({ senha, confirmacao: z.string() })
  .refine((d) => d.senha === d.confirmacao, { path: ["confirmacao"], message: "As senhas não conferem." });

export const esquemaExcluirConta = z.object({
  confirmacao: z.literal("EXCLUIR", { error: 'Digite EXCLUIR, em maiúsculas, para confirmar.' }),
});

export type ErrosCampo = Record<string, string>;

export function errosDoZod(erro: z.ZodError): ErrosCampo {
  const saida: ErrosCampo = {};
  for (const issue of erro.issues) {
    const campo = String(issue.path[0] ?? "geral");
    if (!saida[campo]) saida[campo] = issue.message;
  }
  return saida;
}

/** Traduz mensagens do Supabase Auth sem expor detalhes internos. */
export function traduzirErroAuth(mensagem: string | undefined, codigo?: string): string {
  const m = (mensagem ?? "").toLowerCase();
  if (codigo === "invalid_credentials" || m.includes("invalid login credentials"))
    return "E-mail ou senha incorretos.";
  if (codigo === "email_not_confirmed" || m.includes("email not confirmed"))
    return "Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada.";
  if (codigo === "user_already_exists" || m.includes("already registered"))
    return "Não foi possível concluir o cadastro com esse e-mail.";
  if (codigo === "weak_password" || m.includes("password"))
    return "Senha fraca: use pelo menos 8 caracteres com letras e números.";
  if (codigo === "over_email_send_rate_limit" || codigo === "over_request_rate_limit" || m.includes("rate limit"))
    return "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.";
  if (codigo === "same_password") return "A nova senha precisa ser diferente da atual.";
  if (codigo === "reauthentication_needed") return "Por segurança, entre novamente antes de trocar a senha.";
  return "Não foi possível concluir agora. Tente novamente em instantes.";
}
