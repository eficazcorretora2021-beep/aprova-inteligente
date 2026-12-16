import { expect, test, type Page } from "@playwright/test";
import { concursoComConteudo, daquiA, entrar, novoUsuario, removerUsuario } from "./ajuda";

const PDFS = "tests/fixtures/provas/pdfs";

async function adicionarProva(page: Page, concursoId: string) {
  await page.goto(`/concursos/${concursoId}/provas`);
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Adicionar prova" }) });
  await form.getByLabel("Nome da prova *").fill("Prefeitura de Cidade Exemplo 2025");
  await form.getByLabel("Ano").fill("2025");
  await form.getByLabel("Caderno de questões (PDF)").setInputFiles(`${PDFS}/prova-a.pdf`);
  await form.getByLabel("Gabarito definitivo (PDF, opcional)").setInputFiles(`${PDFS}/gabarito-definitivo.pdf`);
  await form.getByRole("button", { name: "Adicionar prova" }).click();
  await expect(page.getByText("Gabarito definitivo (PDF, opcional): Gabarito lido.")).toBeVisible({ timeout: 30_000 });
}

test.describe("diagnóstico e plano de estudos", () => {
  let usuario: Awaited<ReturnType<typeof novoUsuario>>;
  test.beforeEach(async () => {
    usuario = await novoUsuario("Rebeca");
  });
  test.afterEach(async () => {
    await removerUsuario(usuario.id);
  });

  test("diagnóstico com questões, plano gerado e atividades marcadas", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop");
    test.setTimeout(120_000);
    const concursoId = await concursoComConteudo(usuario.id, { data_prova: daquiA(60) });
    await entrar(page, usuario.email, usuario.senha);
    await adicionarProva(page, concursoId);

    // Diagnóstico
    await page.goto(`/concursos/${concursoId}`);
    await page.getByRole("link", { name: "Diagnóstico" }).click();
    await page.getByLabel("Língua Portuguesa").selectOption("basico");
    await page.getByLabel("Matemática").selectOption("nunca_estudei");
    await page.getByRole("button", { name: "Salvar autoavaliação" }).click();
    await expect(page.getByText("Autoavaliação salva.")).toBeVisible();

    await page.getByRole("button", { name: "Começar as questões" }).click();
    await expect(page.getByText(/Questão 1 de \d+/)).toBeVisible();
    const total = Number((await page.getByText(/Questão 1 de \d+/).textContent())!.match(/de (\d+)/)![1]);
    expect(total).toBe(7); // questão anulada fica de fora
    for (let i = 1; i <= total; i++) {
      await expect(page.getByText(`Questão ${i} de ${total}`)).toBeVisible();
      await page.locator('input[name="resposta"]').first().check();
      if (i === 1) await page.getByLabel("Tenho certeza").check();
      await page.getByRole("button", { name: "Responder" }).click();
    }
    await expect(page.getByText(`Você respondeu às ${total} questões`)).toBeVisible();
    await page.getByRole("button", { name: "Concluir diagnóstico" }).click();
    await expect(page.getByText("Resultado do último diagnóstico")).toBeVisible();
    await expect(page.getByText(/acerto\(s\) em 7 questão/)).toBeVisible();
    await expect(page.getByText(/poucas questões/).first()).toBeVisible();

    // Plano
    await page.getByRole("link", { name: "Ir para o plano de estudos" }).click();
    await page.getByRole("button", { name: "Gerar plano de estudos" }).click();
    await expect(page.getByText("Plano gerado.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "O que estudar hoje" })).toBeVisible();
    const hoje = page.locator("div").filter({ has: page.getByRole("heading", { name: "O que estudar hoje" }) }).last();
    await expect(hoje.getByText("10 questões").first()).toBeVisible();
    await expect(page.getByText("não garante aprovação")).toBeVisible();
    await expect(page.getByText("Fase intensiva").or(page.getByText("Aprofundamento"))).toBeVisible();

    // Marcar atividade como concluída e desfazer
    await hoje.getByRole("button", { name: "Concluída" }).first().click();
    await expect(hoje.getByText(/· Concluída/).first()).toBeVisible();

    // Recalcular cria nova versão
    await page.getByLabel("Motivo do novo cálculo (opcional)").fill("teste de recálculo");
    await page.getByRole("button", { name: "Recalcular plano" }).click();
    await expect(page.getByText(/Versão 2 de 2/)).toBeVisible();
    await expect(page.getByText("(teste de recálculo)")).toBeVisible();
  });

  test("faltando 2 dias: só revisão leve, sem baterias", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop");
    const concursoId = await concursoComConteudo(usuario.id, { data_prova: daquiA(2) });
    await entrar(page, usuario.email, usuario.senha);
    await page.goto(`/concursos/${concursoId}/plano`);
    await page.getByRole("button", { name: "Gerar plano de estudos" }).click();
    await expect(page.getByText("Plano gerado.")).toBeVisible();
    await expect(page.getByText(/Faltam 2 dias ou menos/)).toBeVisible();
    await expect(page.getByText("Questões no plano").locator("..").getByText("0")).toBeVisible();
    await expect(page.getByText(/min · 10 questões/)).toHaveCount(0);
    await expect(page.getByText("Revisão leve").first()).toBeVisible();
  });

  test("sem data da prova: plano provisório com aviso", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop");
    const concursoId = await concursoComConteudo(usuario.id);
    await entrar(page, usuario.email, usuario.senha);
    await page.goto(`/concursos/${concursoId}/plano`);
    await page.getByRole("button", { name: "Gerar plano de estudos" }).click();
    await expect(page.getByText(/plano provisório/)).toBeVisible();
  });

  test("plano e diagnóstico cabem na tela do celular", async ({ page }, info) => {
    test.skip(info.project.name !== "celular");
    const concursoId = await concursoComConteudo(usuario.id, { data_prova: daquiA(40) });
    await entrar(page, usuario.email, usuario.senha);
    await page.goto(`/concursos/${concursoId}/plano`);
    await page.getByRole("button", { name: "Gerar plano de estudos" }).click();
    await expect(page.getByText("Plano gerado.")).toBeVisible();
    for (const rota of ["plano", "diagnostico"]) {
      await page.goto(`/concursos/${concursoId}/${rota}`);
      const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(sobra, rota).toBeLessThanOrEqual(1);
    }
  });

  test("outra pessoa não abre o plano nem o diagnóstico", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop");
    const concursoId = await concursoComConteudo(usuario.id);
    const intrusa = await novoUsuario("Intrusa");
    try {
      await entrar(page, intrusa.email, intrusa.senha);
      for (const rota of ["plano", "diagnostico"]) expect((await page.goto(`/concursos/${concursoId}/${rota}`))?.status()).toBe(404);
    } finally {
      await removerUsuario(intrusa.id);
    }
  });
});
