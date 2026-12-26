import { expect, test } from "@playwright/test";
import { entrar, novoUsuario, removerUsuario } from "./ajuda";

const PDFS = "tests/fixtures/pdfs";

test.describe("cadastro do concurso e leitura do edital", () => {
  let usuario: Awaited<ReturnType<typeof novoUsuario>>;
  test.beforeEach(async () => {
    usuario = await novoUsuario("Rebeca");
  });
  test.afterEach(async () => {
    await removerUsuario(usuario.id);
  });

  async function cadastrar(page: import("@playwright/test").Page, nome: string) {
    await page.getByRole("link", { name: "Cadastrar concurso" }).click();
    await page.getByLabel("Nome do concurso *").fill(nome);
    await page.getByLabel("Cargo pretendido *").fill("Auxiliar Administrativo");
    await page.getByLabel("Horas disponíveis por dia *").fill("3");
    await page.getByRole("button", { name: "Cadastrar concurso" }).click();
    await page.waitForURL(/\/concursos\/[0-9a-f-]{36}$/);
  }

  test("fluxo completo: cadastrar, enviar edital, conferir e salvar", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop");
    await entrar(page, usuario.email, usuario.senha);

    // Validação do formulário
    await page.getByRole("link", { name: "Cadastrar concurso" }).click();
    await page.getByLabel("Nome do concurso *").fill("Prefeitura de Cidade Exemplo");
    await page.getByRole("button", { name: "Cadastrar concurso" }).click();
    await expect(page.getByText("Informe o cargo pretendido.")).toBeVisible();
    await expect(page.getByLabel("Nome do concurso *")).toHaveValue("Prefeitura de Cidade Exemplo"); // nada se perde

    await page.getByLabel("Cargo pretendido *").fill("Auxiliar Administrativo");
    await page.getByLabel("Banca organizadora").fill("AOCP");
    await page.getByRole("button", { name: "Cadastrar concurso" }).click();
    await page.waitForURL(/\/concursos\/[0-9a-f-]{36}$/);
    await expect(page.getByText("Não definida")).toBeVisible();

    // Envio do edital
    await page.getByLabel("Arquivo do edital (PDF, até 20 MB)").setInputFiles(`${PDFS}/edital-valido.pdf`);
    await page.getByRole("button", { name: "Enviar e ler edital" }).click();
    await page.waitForURL(/\/conteudo$/, { timeout: 30_000 });

    // Data encontrada com o trecho do edital
    await expect(page.getByText("25/04/2027", { exact: true })).toBeVisible();
    await expect(page.getByText(/prova objetiva será aplicada/).first()).toBeVisible();
    await expect(page.getByText(/taxa de inscrição/)).toHaveCount(0); // trecho mostra só a frase da prova

    // Disciplinas lidas do edital
    await expect(page.getByLabel("Nome da disciplina 1")).toHaveValue("Língua Portuguesa");
    await expect(page.getByLabel("Questões da disciplina 1")).toHaveValue("15");
    await expect(page.getByLabel("Assuntos da disciplina 1")).toHaveValue(/Classes de palavras\n- Substantivo e adjetivo/);
    await expect(page.getByLabel("Nome da disciplina 4")).toHaveValue("Legislação Municipal");

    // Correções do candidato
    await page.getByRole("button", { name: "Remover disciplina" }).nth(3).click();
    await page.getByRole("button", { name: "+ Adicionar disciplina" }).click();
    await page.getByLabel("Nome da disciplina 4").fill("Atualidades");
    await page.getByLabel("Assuntos da disciplina 4").fill("Economia brasileira\n- Inflação");
    await page.getByRole("button", { name: "Salvar conteúdo programático" }).click();
    await expect(page.getByText("Conteúdo programático salvo.")).toBeVisible();

    await page.getByRole("button", { name: "Confirmar data da prova" }).click();
    await expect(page.getByText("Data da prova confirmada.")).toBeVisible();

    // Resumo do concurso
    await page.getByRole("link", { name: /Prefeitura de Cidade Exemplo/ }).click();
    await page.waitForURL(/\/concursos\/[0-9a-f-]{36}$/);
    await expect(page.getByText("25/04/2027")).toBeVisible();
    await expect(page.getByText("Atualidades")).toBeVisible();
    await expect(page.getByText("Legislação Municipal")).toHaveCount(0);
    await expect(page.getByText("8 assunto(s) · 15 questões")).toBeVisible();

    // Reenviar o mesmo arquivo não reprocessa
    await page.getByRole("button", { name: "É deste mesmo concurso" }).click();
    await page.getByLabel("Arquivo do edital (PDF, até 20 MB)").setInputFiles(`${PDFS}/edital-valido.pdf`);
    await page.getByRole("button", { name: "Enviar e ler edital" }).click();
    await page.waitForURL(/\/conteudo$/);
    await expect(page.getByLabel("Nome da disciplina 4")).toHaveValue("Atualidades"); // edição preservada
  });

  test("PDFs problemáticos mostram mensagens claras", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop");
    await entrar(page, usuario.email, usuario.senha);
    await cadastrar(page, "Concurso teste de arquivos");
    const casos: [string, RegExp][] = [
      ["edital-protegido.pdf", /protegido por senha/],
      ["edital-escaneado.pdf", /imagem escaneada/],
      ["nao-e-pdf.pdf", /não é um PDF válido/],
    ];
    for (const [arquivo, msg] of casos) {
      await page.getByLabel("Arquivo do edital (PDF, até 20 MB)").setInputFiles(`${PDFS}/${arquivo}`);
      await page.getByRole("button", { name: "Enviar e ler edital" }).click();
      await expect(page.getByRole("alert").filter({ hasText: msg }).first()).toBeVisible({ timeout: 20_000 });
    }
    // O sistema continua utilizável: dá para cadastrar o conteúdo manualmente
    await page.getByRole("link", { name: "Cadastrar disciplinas" }).click();
    await expect(page.getByText("Nenhum edital lido para este concurso")).toBeVisible();
  });

  test("vários concursos, edição da data e histórico", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop");
    await entrar(page, usuario.email, usuario.senha);
    await cadastrar(page, "Concurso A");
    await page.getByRole("link", { name: "Aprova Inteligente" }).click();
    await cadastrar(page, "Concurso B");
    await page.getByRole("link", { name: "Editar dados" }).click();
    await page.getByLabel("Data da prova").fill("2030-06-15");
    await page.getByRole("button", { name: "Salvar alterações" }).click();
    await page.waitForURL(/\/concursos\/[0-9a-f-]{36}$/);
    await expect(page.getByText("15/06/2030")).toBeVisible();

    await page.getByRole("link", { name: "Aprova Inteligente" }).click();
    await expect(page.getByRole("link", { name: "Abrir Concurso A" })).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: "Concurso B" })).toContainText("15/06/2030");
  });

  test("outra pessoa não abre o concurso pelo endereço", async ({ page, browser }, info) => {
    test.skip(info.project.name !== "desktop");
    await entrar(page, usuario.email, usuario.senha);
    await cadastrar(page, "Concurso privado");
    const endereco = page.url();

    const outro = await novoUsuario("Intruso");
    const ctx = await browser.newContext();
    const p2 = await ctx.newPage();
    await entrar(p2, outro.email, outro.senha);
    for (const sufixo of ["", "/editar", "/conteudo"]) {
      const r = await p2.goto(endereco + sufixo);
      expect(r?.status()).toBe(404);
    }
    await ctx.close();
    await removerUsuario(outro.id);
  });

  test("formulário do concurso cabe no celular", async ({ page }, info) => {
    test.skip(info.project.name !== "celular");
    await entrar(page, usuario.email, usuario.senha);
    await page.goto("/concursos/novo");
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(sobra).toBeLessThanOrEqual(0);
  });
});
