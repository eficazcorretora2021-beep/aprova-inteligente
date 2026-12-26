import { expect, test } from "@playwright/test";
import { admin, concursoComConteudo, entrar, novoUsuario, removerUsuario } from "./ajuda";

// Site de banca simulado (BUSCA_PROVEDOR=simulado, só com banco local): sem rede e sem custo
test.describe("busca automática de provas pelo nome do concurso", () => {
  let usuario: Awaited<ReturnType<typeof novoUsuario>>;
  test.beforeEach(async () => {
    usuario = await novoUsuario("Rebeca");
  });
  test.afterEach(async () => {
    await removerUsuario(usuario.id);
  });

  test("só com o nome: acha as provas, cria o concurso e monta simulado com questões reais", async ({ page }, info) => {
    test.setTimeout(90_000);
    await entrar(page, usuario.email, usuario.senha);
    await page.goto("/concursos/novo");
    await page.getByLabel("Qual é o concurso?").fill("Cidade Exemplo");
    await page.getByRole("button", { name: "Buscar provas anteriores" }).click();

    // Dois cargos achados: a única pergunta é o cargo
    await expect(page.getByText("Para qual cargo você vai estudar?")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Último concurso encontrado: 2025")).toBeVisible();
    await page.getByRole("button", { name: /Auxiliar Administrativo/ }).click();

    await expect(page.getByText(/^Pronto: \d+ questões de provas reais, com gabarito\.$/)).toBeVisible({ timeout: 30_000 });
    if (info.project.name === "celular") {
      const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(sobra).toBeLessThanOrEqual(1);
    }
    const { data: concursos } = await admin.from("concursos").select("id, nome, cargo").eq("user_id", usuario.id);
    expect(concursos).toMatchObject([{ nome: "Cidade Exemplo", cargo: "Auxiliar Administrativo" }]);

    await page.getByRole("button", { name: "Fazer simulado com questões das provas" }).click();
    await page.waitForURL(/\/simulados\/[0-9a-f-]+$/, { timeout: 30_000 });
    await expect(page.getByText(/Questão oficial/)).toBeVisible();
    await expect(page.getByText(/de provas anteriores, na proporção em que caíram/)).toBeVisible();

    // Nada criado por IA entrou, e as respostas são as do gabarito definitivo
    const { data: itens } = await admin.from("simulado_questoes").select("questoes(origem, gabarito, numero_na_prova)").eq("user_id", usuario.id);
    const qs = itens!.map((i) => i.questoes as unknown as { origem: string; gabarito: string; numero_na_prova: number });
    expect(qs.length).toBeGreaterThanOrEqual(5);
    expect(qs.every((q) => q.origem === "oficial")).toBe(true);
    expect(qs.some((q) => q.numero_na_prova === 7)).toBe(false); // anulada
    const oitava = qs.find((q) => q.numero_na_prova === 8);
    if (oitava) expect(oitava.gabarito).toBe("A");
  });

  test("concurso já cadastrado: usa o cargo dele e não duplica a prova ao buscar de novo", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop");
    test.setTimeout(90_000);
    const id = await concursoComConteudo(usuario.id);
    await entrar(page, usuario.email, usuario.senha);
    await page.goto(`/concursos/${id}/provas`);
    await page.getByRole("button", { name: "Buscar provas anteriores" }).click();
    await expect(page.getByText(/^Pronto: \d+ questões/)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Provas confirmadas (1)")).toBeVisible();
    await page.getByRole("button", { name: "Buscar provas anteriores" }).click();
    await expect(page.getByText("Já estava no seu concurso.")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Provas confirmadas (1)")).toBeVisible();
  });

  test("prova que não abre e concurso desconhecido são avisados, sem inventar", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop");
    test.setTimeout(90_000);
    await entrar(page, usuario.email, usuario.senha);
    await page.goto("/concursos/novo");
    await page.getByLabel("Qual é o concurso?").fill("Concurso que não existe");
    await page.getByRole("button", { name: "Buscar provas anteriores" }).click();
    await expect(page.getByText(/Não encontramos provas de/)).toBeVisible({ timeout: 30_000 });

    await page.getByLabel("Qual é o concurso?").fill("Cidade Exemplo");
    await page.getByRole("button", { name: "Buscar provas anteriores" }).click();
    await page.getByRole("button", { name: /Motorista/ }).click();
    await expect(page.getByText("O site respondeu com erro 404.")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/A prova de 2025 não pôde ser baixada/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Abrir no site da banca" })).toBeVisible();
  });
});
