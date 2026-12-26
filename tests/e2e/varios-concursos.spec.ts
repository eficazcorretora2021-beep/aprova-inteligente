import { expect, test } from "@playwright/test";
import { admin, concursoComConteudo, daquiA, entrar, novoUsuario, removerUsuario } from "./ajuda";

test.describe("vários concursos ao mesmo tempo", () => {
  let usuario: Awaited<ReturnType<typeof novoUsuario>>;
  test.beforeEach(async () => {
    usuario = await novoUsuario("Rebeca");
  });
  test.afterEach(async () => {
    await removerUsuario(usuario.id);
  });

  test("começa um concurso, cadastra outro e volta ao primeiro exatamente onde parou", async ({ page }) => {
    test.setTimeout(120_000);
    const a = await concursoComConteudo(usuario.id, { nome: "Concurso UFPE", data_prova: daquiA(40) });
    await admin.from("editais").insert({ user_id: usuario.id, concurso_id: a, storage_path: `${usuario.id}/${a}/x.pdf`, nome_arquivo: "edital-ufpe.pdf", sha256: "a".repeat(64), tamanho_bytes: 10, status_extracao: "concluida" }).throwOnError();
    await entrar(page, usuario.email, usuario.senha);

    // Plano e bateria começada no primeiro concurso (1 resposta)
    await page.goto(`/concursos/${a}/plano`);
    await page.getByRole("button", { name: "Gerar plano de estudos" }).click();
    await expect(page.getByText("Plano gerado.")).toBeVisible();
    await page.getByRole("link", { name: /^Começar:/ }).first().click();
    await page.waitForURL(/\/atividades\/[0-9a-f-]{36}$/);
    const bateria = new URL(page.url()).pathname;
    await page.getByRole("button", { name: /Montar|Começar|Preparar/ }).first().click();
    await page.getByRole("radio").first().check({ timeout: 30_000 });
    await page.getByRole("button", { name: /Responder/ }).click();
    await expect.poll(async () => (await admin.from("respostas").select("id", { count: "exact", head: true }).eq("user_id", usuario.id)).count).toBe(1);

    // O edital de outro concurso não entra por engano no primeiro: a tela pergunta e leva ao cadastro
    await page.goto(`/concursos/${a}`);
    await expect(page.getByLabel("Arquivo do edital (PDF, até 20 MB)")).toHaveCount(0);
    await page.getByRole("link", { name: "É de outro concurso" }).click();
    await page.getByLabel("Nome do concurso *").fill("Concurso BNB");
    await page.getByLabel("Cargo pretendido *").fill("Analista Bancário");
    await page.getByLabel("Horas disponíveis por dia *").fill("2");
    await page.getByRole("button", { name: "Cadastrar concurso" }).click();
    await page.waitForURL((u) => /\/concursos\/[0-9a-f-]{36}$/.test(u.pathname) && !u.pathname.endsWith(a));
    const b = page.url().split("/").pop()!;
    await expect(page.getByText("Você está em: Concurso BNB")).toBeVisible();
    await expect(page.getByLabel("Arquivo do edital (PDF, até 20 MB)")).toBeVisible();

    // O painel abre no último concurso aberto e mostra os dois
    await page.goto("/painel");
    await expect(page.getByRole("heading", { name: "Concurso BNB", level: 2 })).toBeVisible();
    await expect(page.getByRole("link", { name: "Enviar o edital: Concurso BNB" })).toHaveAttribute("href", `/concursos/${b}`);

    // Volta ao primeiro pela lista: cai na mesma bateria, com a resposta guardada
    await page.getByRole("link", { name: "Meus concursos" }).click();
    await page.waitForURL(/\/concursos$/);
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(sobra).toBeLessThanOrEqual(1);
    await page.getByRole("link", { name: "Continuar de onde parei: Concurso UFPE" }).click();
    await expect(page).toHaveURL(new RegExp(`${bateria}$`));
    await expect(page.getByText("Você está em: Concurso UFPE")).toBeVisible();

    // Troca rápida, de dentro de um concurso para o outro
    await page.getByText("Trocar de concurso").click();
    await page.getByRole("link", { name: "Concurso BNB", exact: true }).click();
    await expect(page.getByText("Você está em: Concurso BNB")).toBeVisible();

    // Nada do primeiro se perdeu
    const { data: ca } = await admin.from("concursos").select("data_prova").eq("id", a).single();
    expect(ca!.data_prova).toBe(daquiA(40));
    expect((await admin.from("respostas").select("id", { count: "exact", head: true }).eq("user_id", usuario.id)).count).toBe(1);
    expect((await admin.from("planos").select("id", { count: "exact", head: true }).eq("concurso_id", a).eq("ativo", true)).count).toBe(1);
  });
});
