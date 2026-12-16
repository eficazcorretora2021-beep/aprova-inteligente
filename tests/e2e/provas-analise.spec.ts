import { expect, test } from "@playwright/test";
import { concursoComConteudo, entrar, novoUsuario, removerUsuario } from "./ajuda";

const PDFS = "tests/fixtures/provas/pdfs";

test.describe("provas anteriores e análise de incidência", () => {
  let usuario: Awaited<ReturnType<typeof novoUsuario>>;
  let concursoId: string;
  test.beforeEach(async () => {
    usuario = await novoUsuario("Rebeca");
    concursoId = await concursoComConteudo(usuario.id);
  });
  test.afterEach(async () => {
    await removerUsuario(usuario.id);
  });

  test("adiciona prova com gabaritos, revisa questões e calcula a análise", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop");
    test.setTimeout(90_000);
    await entrar(page, usuario.email, usuario.senha);
    await page.goto(`/concursos/${concursoId}`);
    await page.getByRole("link", { name: "Provas anteriores" }).click();
    await expect(page.getByRole("heading", { name: "Provas anteriores" })).toBeVisible();

    // Sem chave de busca configurada, a pesquisa avisa em vez de fingir resultados
    await page.getByRole("button", { name: /Pesquisar provas/ }).click();
    await expect(page.getByText("A pesquisa automática ainda não está configurada")).toBeVisible();

    // Análise antes de ter provas: usa só o edital e avisa
    await page.goto(`/concursos/${concursoId}/analise`);
    await page.getByRole("button", { name: "Calcular análise" }).click();
    await expect(page.getByText("Sem dados de provas (baseada só no edital)")).toBeVisible();

    // Adiciona a prova pelo PDF, com gabarito preliminar e definitivo
    await page.goto(`/concursos/${concursoId}/provas`);
    const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Adicionar prova" }) });
    await form.getByLabel("Nome da prova *").fill("Prefeitura de Cidade Exemplo 2025");
    await form.getByLabel("Ano").fill("2025");
    await form.getByLabel("Do mesmo cargo (ou equivalente)").check();
    await form.getByLabel("Do mesmo órgão").check();
    await form.getByLabel("Caderno de questões (PDF)").setInputFiles(`${PDFS}/prova-a.pdf`);
    await form.getByLabel("Gabarito preliminar (PDF, opcional)").setInputFiles(`${PDFS}/gabarito-preliminar.pdf`);
    await form.getByLabel("Gabarito definitivo (PDF, opcional)").setInputFiles(`${PDFS}/gabarito-definitivo.pdf`);
    await form.getByRole("button", { name: "Adicionar prova" }).click();
    await expect(page.getByText("Caderno de questões (PDF): Questões extraídas.")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Gabarito definitivo (PDF, opcional): Gabarito lido.")).toBeVisible({ timeout: 30_000 });

    await expect(page.getByText("Provas confirmadas (1)")).toBeVisible();
    await expect(page.getByText(/Relevância 5\/5/)).toBeVisible();
    await page.getByRole("link", { name: "8 questões" }).click();

    // Revisão: gabarito por questão, anulada indicada, assunto classificado
    await expect(page.getByText("Questão 7")).toBeVisible();
    await expect(page.getByText(/^Anulada/)).toBeVisible();
    await expect(page.getByText(/^Gabarito definitivo: B/).first()).toBeVisible();
    const seletor = page.getByLabel("Assunto da questão 2");
    await expect(seletor).toHaveValue(/.+/); // classificada automaticamente
    await seletor.selectOption({ label: "Concordância verbal e nominal" });
    await expect(page.getByText("Salvo")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Assunto (definido por você):")).toBeVisible();

    // Análise com a prova
    await page.goto(`/concursos/${concursoId}/analise`);
    await page.getByRole("button", { name: "Recalcular análise" }).click();
    await expect(page.getByText("Análise calculada.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Questões por disciplina" })).toBeVisible();
    await expect(page.getByText("Baixa (poucas provas ou questões)")).toBeVisible();
    await expect(page.getByText(/não garante/i).first()).toBeVisible();
    await page.getByText("Ver como tabela").click();
    await expect(page.getByRole("cell", { name: "Língua Portuguesa", exact: true })).toBeVisible();
    await expect(page.getByRole("cell", { name: /^Concordância verbal e nominal/ })).toBeVisible();

    // Com dados, a página também cabe numa tela de celular
    await page.setViewportSize({ width: 390, height: 800 });
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(sobra).toBeLessThanOrEqual(1);
    await expect(page.getByRole("columnheader", { name: "Prioridade" })).toBeInViewport();
  });

  test("páginas de provas e análise cabem na tela do celular", async ({ page }, info) => {
    test.skip(info.project.name !== "celular");
    await entrar(page, usuario.email, usuario.senha);
    for (const rota of ["provas", "analise"]) {
      await page.goto(`/concursos/${concursoId}/${rota}`);
      const largura = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(largura, rota).toBeLessThanOrEqual(1);
    }
  });

  test("outra pessoa não abre as provas nem a análise", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop");
    const intrusa = await novoUsuario("Intrusa");
    try {
      await entrar(page, intrusa.email, intrusa.senha);
      for (const rota of ["provas", "analise"]) {
        const r = await page.goto(`/concursos/${concursoId}/${rota}`);
        expect(r?.status()).toBe(404);
      }
    } finally {
      await removerUsuario(intrusa.id);
    }
  });
});
