import { describe, expect, it } from "vitest";
import {
  errosDoZod,
  esquemaCadastro,
  esquemaEntrar,
  esquemaExcluirConta,
  esquemaNovaSenha,
  traduzirErroAuth,
} from "@/lib/auth/validacao";

const base = { nome: "Maria", email: "  Maria@Exemplo.com ", senha: "senha1234", confirmacao: "senha1234", aceite: "on" };

describe("cadastro", () => {
  it("aceita dados válidos e normaliza o e-mail", () => {
    const r = esquemaCadastro.parse(base);
    expect(r.email).toBe("maria@exemplo.com");
  });
  it.each([
    ["senha curta", { senha: "a1", confirmacao: "a1" }, "senha"],
    ["senha sem número", { senha: "somenteletras", confirmacao: "somenteletras" }, "senha"],
    ["senha sem letra", { senha: "12345678", confirmacao: "12345678" }, "senha"],
    ["senhas diferentes", { confirmacao: "outra1234" }, "confirmacao"],
    ["e-mail inválido", { email: "naoeemail" }, "email"],
    ["sem aceite dos termos", { aceite: undefined }, "aceite"],
    ["nome vazio", { nome: " " }, "nome"],
    ["senha acima de 72", { senha: "a1".repeat(40), confirmacao: "a1".repeat(40) }, "senha"],
  ])("rejeita %s", (_, alteracao, campo) => {
    const r = esquemaCadastro.safeParse({ ...base, ...alteracao });
    expect(r.success).toBe(false);
    if (!r.success) expect(errosDoZod(r.error)[campo]).toBeTruthy();
  });
});

describe("entrar, nova senha e exclusão", () => {
  it("exige e-mail e senha", () => {
    expect(esquemaEntrar.safeParse({ email: "", senha: "" }).success).toBe(false);
  });
  it("nova senha exige confirmação igual", () => {
    expect(esquemaNovaSenha.safeParse({ senha: "nova12345", confirmacao: "nova12345" }).success).toBe(true);
    expect(esquemaNovaSenha.safeParse({ senha: "nova12345", confirmacao: "x" }).success).toBe(false);
  });
  it("exclusão exige digitar EXCLUIR exatamente", () => {
    expect(esquemaExcluirConta.safeParse({ confirmacao: "EXCLUIR" }).success).toBe(true);
    expect(esquemaExcluirConta.safeParse({ confirmacao: "excluir" }).success).toBe(false);
  });
});

describe("mensagens de erro de autenticação", () => {
  it("não revela se o e-mail existe", () => {
    expect(traduzirErroAuth("User already registered", "user_already_exists")).not.toMatch(/já existe|cadastrado/i);
  });
  it("traduz credenciais inválidas e limite de tentativas", () => {
    expect(traduzirErroAuth("Invalid login credentials", "invalid_credentials")).toBe("E-mail ou senha incorretos.");
    expect(traduzirErroAuth("x", "over_request_rate_limit")).toMatch(/Muitas tentativas/);
  });
  it("tem mensagem genérica para erros desconhecidos", () => {
    expect(traduzirErroAuth("stack trace interno", "algo")).toMatch(/Tente novamente/);
  });
});
