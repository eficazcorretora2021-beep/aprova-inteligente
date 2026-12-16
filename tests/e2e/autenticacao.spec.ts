import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { linkDoEmail } from "./mailpit";

test.describe.configure({ mode: "serial" });

const email = `e2e-${randomUUID().slice(0, 8)}@exemplo.test`;
const senha = "senhaForte123";
const novaSenha = "outraSenha456";

test("visitante é levado ao login ao abrir área protegida", async ({ page }) => {
  for (const rota of ["/painel", "/conta"]) {
    await page.goto(rota);
    await expect(page).toHaveURL(new RegExp(`/entrar\\?proximo=${encodeURIComponent(rota)}`));
  }
});

test("cadastro valida campos e exige confirmação por e-mail", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "fluxo completo roda uma vez");
  await page.goto("/cadastrar");
  await page.getByLabel("Nome").fill("Rebeca Teste");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill("fraca");
  await page.getByLabel("Confirme a senha").fill("fraca");
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByText("A senha precisa ter pelo menos 8 caracteres.")).toBeVisible();
  await expect(page.getByText("É preciso aceitar os termos")).toBeVisible();

  await page.getByLabel("Senha", { exact: true }).fill(senha);
  await page.getByLabel("Confirme a senha").fill(senha);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByText("Enviamos um link de confirmação")).toBeVisible();

  // Antes de confirmar, não entra
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("Confirme seu e-mail")).toBeVisible();

  const link = await linkDoEmail(email, /confirm/i);
  await page.goto(link);
  await expect(page).toHaveURL(/\/painel$/);
  await expect(page.getByRole("heading", { name: "Olá, Rebeca Teste!" })).toBeVisible();
});

test("login, sessão mantida ao recarregar e saída", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop");
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("senhaErrada1");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();

  await page.getByLabel("Senha").fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/painel$/);
  await page.reload();
  await expect(page.getByRole("heading", { name: /Olá/ })).toBeVisible();

  // Logado, a tela de login redireciona ao painel
  await page.goto("/entrar");
  await expect(page).toHaveURL(/\/painel$/);

  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  await page.goto("/painel");
  await expect(page).toHaveURL(/\/entrar\?proximo=/);
});

test("recuperação de senha por e-mail", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop");
  await page.goto("/recuperar-senha");
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("button", { name: "Enviar link" }).click();
  await expect(page.getByText("Se houver uma conta com esse e-mail")).toBeVisible();

  const link = await linkDoEmail(email, /reset|password|senha/i);
  await page.goto(link);
  await expect(page).toHaveURL(/\/conta\/nova-senha$/);
  await page.getByLabel("Nova senha", { exact: true }).fill(novaSenha);
  await page.getByLabel("Confirme a nova senha").fill(novaSenha);
  await page.getByRole("button", { name: "Salvar nova senha" }).click();
  await expect(page.getByText("Senha alterada com sucesso.")).toBeVisible();

  await page.getByRole("button", { name: "Sair" }).click();
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();
  await page.getByLabel("Senha").fill(novaSenha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/painel$/);
});

test("pedido de recuperação para e-mail inexistente não revela nada", async ({ page }) => {
  await page.goto("/recuperar-senha");
  await page.getByLabel("E-mail").fill(`naoexiste-${randomUUID().slice(0, 6)}@exemplo.test`);
  await page.getByRole("button", { name: "Enviar link" }).click();
  await expect(page.getByText("Se houver uma conta com esse e-mail")).toBeVisible();
});

test("link de e-mail inválido mostra aviso", async ({ page }) => {
  await page.goto("/auth/confirmar?token_hash=invalido&type=signup");
  await expect(page).toHaveURL(/\/entrar\?erro=link_invalido/);
  await expect(page.getByText("O link expirou ou já foi usado")).toBeVisible();
});

test("telas cabem no celular sem rolagem lateral", async ({ page }) => {
  for (const rota of ["/", "/entrar", "/cadastrar", "/recuperar-senha", "/termos", "/privacidade"]) {
    await page.goto(rota);
    const largura = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(largura, rota).toBeLessThanOrEqual(0);
  }
});

test("exclusão de conta apaga tudo e impede novo login", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop");
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(novaSenha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/painel$/);

  await page.goto("/conta");
  await page.getByLabel("Para confirmar, digite EXCLUIR").fill("excluir");
  await page.getByRole("button", { name: /Excluir minha conta/ }).click();
  await expect(page.getByText("Digite EXCLUIR, em maiúsculas")).toBeVisible();

  await page.getByLabel("Para confirmar, digite EXCLUIR").fill("EXCLUIR");
  await page.getByRole("button", { name: /Excluir minha conta/ }).click();
  await expect(page.getByText("Sua conta e todos os seus dados foram excluídos.")).toBeVisible();

  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(novaSenha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();
});
