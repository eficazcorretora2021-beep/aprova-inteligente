import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { admin, concursoComConteudo, daquiA, entrar, novoUsuario, removerUsuario } from "./ajuda";

const formatar = (iso: string) => iso.split("-").reverse().join("/");

async function semRolagemLateral(page: Page) {
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sobra).toBeLessThanOrEqual(1);
}

test.describe("painel principal e navegação", () => {
  let usuario: Awaited<ReturnType<typeof novoUsuario>>;
  let questao: string | null = null;
  test.beforeEach(async () => {
    usuario = await novoUsuario("Rebeca");
  });
  test.afterEach(async () => {
    await removerUsuario(usuario.id);
    if (questao) await admin.from("questoes").delete().eq("id", questao);
    questao = null;
  });

  test("painel sem concurso orienta o primeiro passo", async ({ page }) => {
    await entrar(page, usuario.email, usuario.senha);
    await page.goto("/painel");
    await expect(page.getByRole("heading", { name: "Comece por aqui" })).toBeVisible();
    await semRolagemLateral(page);
  });

  test("painel com dados reais: hoje, revisão atrasada, indicadores, gráficos e troca de concurso", async ({ page }) => {
    test.setTimeout(120_000);
    const concursoId = await concursoComConteudo(usuario.id, { data_prova: daquiA(40), data_inicio: daquiA(-3) });
    await concursoComConteudo(usuario.id, { nome: "Concurso Secundário", data_prova: daquiA(200) });
    // 10 respostas em Porcentagem (3 certas): assunto crítico com amostra suficiente
    const { data: assunto } = await admin.from("assuntos").select("id, chave").eq("user_id", usuario.id).eq("nome", "Porcentagem").order("created_at").limit(1).single();
    const { data: q } = await admin
      .from("questoes")
      .insert({
        owner_user_id: null, origem: "inedita_ia", disciplina_chave: "matematica", assunto_chave: `${assunto!.chave}-${randomUUID().slice(0, 6)}`, tipo: "multipla_escolha",
        enunciado: `Questão do painel ${randomUUID()}`, alternativas: [{ letra: "A", texto: "1" }, { letra: "B", texto: "2" }], gabarito: "A",
        gabarito_status: "definitivo", modelo_ia: "simulado-1", prompt_versao: "t", content_hash: randomUUID(),
      })
      .select("id")
      .single();
    questao = q!.id;
    await admin.from("respostas").insert(
      Array.from({ length: 10 }, (_, i) => ({
        user_id: usuario.id, questao_id: q!.id, assunto_id: assunto!.id, resposta: i < 3 ? "A" : "B", correta: i < 3, tempo_segundos: 60,
        respondida_em: `${i < 5 ? daquiA(-2) : daquiA(-1)}T10:00:00-03:00`,
      })),
    );
    await admin.from("desempenho_assuntos").insert({ user_id: usuario.id, assunto_id: assunto!.id, total_respondidas: 10, total_acertos: 3, sessoes: 2, status: "necessita_reforco" });

    await entrar(page, usuario.email, usuario.senha);
    await page.goto(`/concursos/${concursoId}/plano`);
    await page.getByRole("button", { name: "Gerar plano de estudos" }).click();
    await expect(page.getByText("Plano gerado.")).toBeVisible();
    // Uma revisão que ficou para trás (ontem, pendente)
    const { data: plano } = await admin.from("planos").select("id").eq("concurso_id", concursoId).eq("ativo", true).single();
    const { data: rev } = await admin.from("atividades").insert({
      user_id: usuario.id, plano_id: plano!.id, data: daquiA(-1), ordem: 1, tipo: "revisao", assunto_id: assunto!.id, objetivo: "Revisão 1", tempo_sugerido_min: 15, qtd_questoes: 5,
    }).select("id").single();
    expect(rev).not.toBeNull();

    await page.getByRole("link", { name: "Aprova Inteligente" }).click();
    await expect(page).toHaveURL(/\/painel$/);
    await expect(page.getByText("Concurso ativo")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Prefeitura de Cidade Exemplo", level: 2 })).toBeVisible();
    await expect(page.getByText("Faltam 40 dia(s)", { exact: true })).toBeVisible();

    const hoje = page.getByRole("region", { name: "O que preciso estudar hoje?" });
    await expect(hoje.getByText(`Revisão atrasada (era ${formatar(daquiA(-1))})`)).toBeVisible();
    await expect(hoje.getByText("Assunto crítico").first()).toBeVisible();
    await expect(hoje.getByRole("link", { name: /^Começar:/ }).first()).toBeVisible();
    await expect(page.getByText("10", { exact: true }).first()).toBeVisible(); // questões feitas
    await expect(page.getByText("30%", { exact: true }).first()).toBeVisible(); // acertos
    await expect(page.getByText("10 min", { exact: true })).toBeVisible(); // horas estimadas
    await expect(page.getByText("1 de 8 assuntos já trabalhados")).toBeVisible();
    await expect(page.getByRole("link", { name: "Reforço: Porcentagem" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Desempenho por disciplina" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Situação dos assuntos" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Evolução semanal" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Próximas atividades" })).toBeVisible();
    await semRolagemLateral(page);
    await expect(page.getByText("até hoje, 1 atrasada(s)")).toBeVisible();

    // Começar a atividade a partir do painel
    await hoje.getByRole("link", { name: /^Começar:/ }).first().click();
    await expect(page).toHaveURL(/\/atividades\//);
    await expect(page.getByRole("link", { name: "Plano de estudos", exact: true })).toHaveAttribute("aria-current", "page");
    await semRolagemLateral(page);

    // Troca de concurso no painel
    await page.goto("/painel");
    await page.getByLabel("Concurso mostrado no painel").selectOption({ label: "Concurso Secundário" });
    await page.getByRole("button", { name: "Mostrar" }).click();
    await expect(page.getByRole("heading", { name: "Concurso Secundário", level: 2 })).toBeVisible();
    await expect(page.getByText("Você ainda não tem plano de estudos.")).toBeVisible();
  });

  test("navegação do concurso em todas as telas, no celular sem rolagem lateral; outra pessoa recebe 404", async ({ page, browser }) => {
    test.setTimeout(120_000);
    const concursoId = await concursoComConteudo(usuario.id, { data_prova: daquiA(40) });
    await entrar(page, usuario.email, usuario.senha);
    await page.goto(`/concursos/${concursoId}`);
    const secoes: [string, string][] = [
      ["Plano de estudos", "/plano"], ["Simulados", "/simulados"], ["Relatórios", "/relatorios"], ["Reforço", "/reforco"],
      ["Diagnóstico", "/diagnostico"], ["Provas anteriores", "/provas"], ["Análise de incidência", "/analise"], ["Conteúdo programático", "/conteudo"], ["Visão geral", ""],
    ];
    const nav = page.getByRole("navigation", { name: "Seções do concurso" });
    for (const [nome, caminho] of secoes) {
      await nav.getByRole("link", { name: nome, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/concursos/${concursoId}${caminho}$`));
      await expect(nav.getByRole("link", { name: nome, exact: true })).toHaveAttribute("aria-current", "page");
      await semRolagemLateral(page);
    }

    const intruso = await novoUsuario("Intruso");
    const ctx = await browser.newContext();
    const outra = await ctx.newPage();
    try {
      await entrar(outra, intruso.email, intruso.senha);
      for (const c of ["", "/plano", "/conteudo"]) expect((await outra.goto(`/concursos/${concursoId}${c}`))?.status()).toBe(404);
      expect((await outra.goto("/concursos/nao-e-um-id/plano"))?.status()).toBe(404);
      await outra.goto("/painel");
      await expect(outra.getByText("Prefeitura de Cidade Exemplo")).toHaveCount(0);
    } finally {
      await ctx.close();
      await removerUsuario(intruso.id);
    }
  });

  test("tablet (768 px): painel e telas do concurso cabem sem rolagem lateral", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop");
    test.setTimeout(90_000);
    const concursoId = await concursoComConteudo(usuario.id, { data_prova: daquiA(40) });
    await page.setViewportSize({ width: 768, height: 1024 });
    await entrar(page, usuario.email, usuario.senha);
    await page.goto(`/concursos/${concursoId}/plano`);
    await page.getByRole("button", { name: "Gerar plano de estudos" }).click();
    await expect(page.getByText("Plano gerado.")).toBeVisible();
    for (const url of ["/painel", `/concursos/${concursoId}`, `/concursos/${concursoId}/plano`, `/concursos/${concursoId}/simulados`, `/concursos/${concursoId}/relatorios`]) {
      await page.goto(url);
      await semRolagemLateral(page);
    }
    await page.goto("/painel");
    await expect(page.getByRole("region", { name: "O que preciso estudar hoje?" }).getByRole("link", { name: /^Começar:/ }).first()).toBeVisible();
  });
});
