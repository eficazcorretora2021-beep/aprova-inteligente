import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { admin, concursoComConteudo, daquiA, entrar, novoUsuario, removerUsuario } from "./ajuda";

async function assuntosNovos(userId: string) {
  const { data } = await admin.from("assuntos").select("id, chave").eq("user_id", userId);
  for (const a of data ?? []) await admin.from("assuntos").update({ chave: `${a.chave} ${randomUUID().slice(0, 8)}` }).eq("id", a.id);
}

async function bateria(page: Page, escolher: "primeira" | "ultima") {
  await page.getByRole("button", { name: "Começar a bateria de 10 questões" }).click();
  for (let i = 1; i <= 10; i++) {
    await expect(page.getByText(`Questão ${i} de 10`)).toBeVisible();
    const radios = page.locator('input[name="resposta"]');
    await (escolher === "primeira" ? radios.first() : radios.last()).check();
    await page.getByRole("button", { name: "Responder" }).click();
    await page.getByRole("button", { name: i < 10 ? "Próxima questão" : "Ver o fim da bateria" }).click();
  }
  await page.getByRole("button", { name: "Finalizar bateria e ver o resultado" }).click();
}

test.describe("reforço: aulas, mapa mental e áudio", () => {
  let usuario: Awaited<ReturnType<typeof novoUsuario>>;
  test.beforeEach(async () => {
    usuario = await novoUsuario("Rebeca");
  });
  test.afterEach(async () => {
    await removerUsuario(usuario.id);
  });

  test("erra o assunto, recebe aulas, assiste, melhora; mapa e áudio", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop");
    test.setTimeout(180_000);
    const concursoId = await concursoComConteudo(usuario.id, { data_prova: daquiA(60) });
    await assuntosNovos(usuario.id);
    await entrar(page, usuario.email, usuario.senha);
    await page.goto(`/concursos/${concursoId}/plano`);
    await page.getByRole("button", { name: "Gerar plano de estudos" }).click();
    await expect(page.getByText("Plano gerado.")).toBeVisible();
    await page.getByRole("link", { name: /^Começar:/ }).first().click();
    await bateria(page, "ultima");
    await expect(page.getByText("0 de 10")).toBeVisible();

    // Reforço do assunto
    await page.getByRole("link", { name: "Reforço deste assunto: aulas gratuitas, mapa mental e áudio" }).click();
    await expect(page.getByText(/Você acertou 0 de 10 questões \(0%\)\. Reforço intensivo\./)).toBeVisible();
    await page.getByRole("button", { name: "Procurar aulas gratuitas no YouTube" }).click();
    await expect(page.getByText("3 aula(s) recomendada(s).")).toBeVisible();
    const aulas = page.locator("li").filter({ hasText: "Fonte: YouTube" });
    await expect(aulas).toHaveCount(3);
    await expect(aulas.first().getByText("não informado pelo YouTube (veja o canal)")).toBeVisible();
    await expect(aulas.first().getByText(/reforço intensivo recomendado/)).toBeVisible();
    await expect(page.getByText(/\[SIMULADO\] Aula 6/)).toHaveCount(0); // vídeo privado descartado

    // Aula no plano, assistida, avaliada e 10 questões depois
    const primeira = aulas.first();
    await primeira.getByRole("button", { name: "Colocar no plano de hoje" }).click();
    await expect(page.getByText(/Aula incluída no plano de hoje \(\d+ min reservados\)/)).toBeVisible();
    await primeira.getByLabel("Ajudou muito").check();
    await primeira.getByRole("button", { name: "Já assisti a esta aula" }).click();
    await expect(primeira.getByText(/Assistida em .*Sua avaliação: Ajudou muito\./)).toBeVisible();
    await primeira.getByRole("button", { name: "Fazer 10 questões deste assunto" }).click();
    await page.waitForURL(/\/atividades\//);
    await bateria(page, "primeira");
    await expect(page.getByText("Antes da aula: 0% de acertos neste assunto. Depois da aula: 100%. Você melhorou!")).toBeVisible();

    // Mapa mental a partir dos erros
    await page.goto(page.url().replace(/\/atividades\/.*/, "/reforco"));
    await page.getByRole("link", { name: /^Abrir reforço:/ }).first().click();
    await expect(page.getByText(/Antes: 0% · Depois da aula: 100%\./)).toBeVisible();
    await page.getByRole("button", { name: "Gerar mapa mental dos meus erros" }).click();
    await expect(page.getByText("[SIMULADO] Conceito central")).toBeVisible();
    await expect(page.getByText("Erro comum", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Gerar novo mapa com meus erros recentes" }).click();
    await expect(page.getByText(/não tem erros novos desde o último mapa/)).toBeVisible();

    // Áudio com duas vozes (sob demanda)
    await page.getByRole("button", { name: "Gerar áudio: professor e aluno" }).click();
    await expect(page.getByText("Áudio pronto.")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("audio")).toHaveCount(1);
    await page.getByText(/Ler a conversa/).click();
    await expect(page.getByText("[SIMULADO] Professor, eu sempre erro essa parte.")).toBeVisible();
    const src = await page.locator("audio").getAttribute("src");
    const resp = await page.request.get(src!);
    expect(resp.status()).toBe(200);
    expect((await resp.body()).subarray(0, 4).toString()).toBe("RIFF");

    // A aula aparece no plano
    await page.goto(`/concursos/${concursoId}/plano`);
    await expect(page.getByRole("link", { name: /^Abrir a aula:/ }).first()).toBeVisible();
    const { count } = await admin.from("uso_ia").select("id", { count: "exact", head: true }).eq("user_id", usuario.id).eq("operacao", "audio_tts");
    expect(count).toBe(1);
  });

  test("celular: reforço cabe na tela; outra pessoa não abre", async ({ page, browser }, info) => {
    test.skip(info.project.name !== "celular");
    const concursoId = await concursoComConteudo(usuario.id, { data_prova: daquiA(60) });
    const { data: as } = await admin.from("assuntos").select("id").eq("user_id", usuario.id).limit(1);
    await entrar(page, usuario.email, usuario.senha);
    await page.goto(`/concursos/${concursoId}/reforco/${as![0].id}`);
    await page.getByRole("button", { name: "Procurar aulas gratuitas no YouTube" }).click();
    await expect(page.getByText(/aula\(s\) recomendada\(s\)/)).toBeVisible();
    await page.getByRole("button", { name: "Gerar mapa mental dos meus erros" }).click();
    await expect(page.getByText("[SIMULADO] Conceito central")).toBeVisible();
    const largura = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(largura).toBeLessThanOrEqual(0);
    const outro = await novoUsuario("Intrusa");
    try {
      const ctx = await browser.newContext();
      const p2 = await ctx.newPage();
      await entrar(p2, outro.email, outro.senha);
      expect((await p2.goto(page.url()))?.status()).toBe(404);
      await ctx.close();
    } finally {
      await removerUsuario(outro.id);
    }
  });
});
