import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { admin, concursoComConteudo, daquiA, entrar, novoUsuario, removerUsuario } from "./ajuda";

/** Gera o plano e abre a primeira atividade de estudo de hoje. */
async function abrirPrimeiraAtividade(page: Page, concursoId: string) {
  await page.goto(`/concursos/${concursoId}/plano`);
  await page.getByRole("button", { name: "Gerar plano de estudos" }).click();
  await expect(page.getByText("Plano gerado.")).toBeVisible();
  const hoje = page.locator("div").filter({ has: page.getByRole("heading", { name: "O que estudar hoje" }) }).last();
  await hoje.getByRole("link", { name: /^Começar:/ }).first().click();
  await expect(page.getByRole("heading", { name: "Bateria de questões" })).toBeVisible();
}

/** Assuntos com chave única: o catálogo compartilhado começa vazio para este teste. */
async function assuntosNovos(userId: string) {
  const { data } = await admin.from("assuntos").select("id, chave").eq("user_id", userId);
  for (const a of data ?? []) await admin.from("assuntos").update({ chave: `${a.chave} ${randomUUID().slice(0, 8)}` }).eq("id", a.id);
}

async function responderTodas(page: Page, escolher: "primeira" | "ultima") {
  for (let i = 1; i <= 10; i++) {
    await expect(page.getByText(`Questão ${i} de 10`)).toBeVisible();
    const radios = page.locator('input[name="resposta"]');
    await (escolher === "primeira" ? radios.first() : radios.last()).check();
    await page.getByRole("button", { name: "Responder" }).click();
    await expect(page.getByText(/Você acertou!|Você errou\./)).toBeVisible();
    if (i === 1 && escolher === "ultima") {
      await page.getByRole("button", { name: "Por que errei? (professor)" }).click();
      await expect(page.getByText("Professor · Tipo de erro: Conceito não compreendido")).toBeVisible();
      await expect(page.getByText("[SIMULADO] Por que o gabarito está certo.")).toBeVisible();
    }
    await page.getByRole("button", { name: i < 10 ? "Próxima questão" : "Ver o fim da bateria" }).click();
  }
}

test.describe("baterias de questões e professor", () => {
  let usuario: Awaited<ReturnType<typeof novoUsuario>>;
  test.beforeEach(async () => {
    usuario = await novoUsuario("Rebeca");
  });
  test.afterEach(async () => {
    await removerUsuario(usuario.id);
  });

  test("bateria de 10, professor, recuperação e comparação antes/depois", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop");
    test.setTimeout(180_000);
    const concursoId = await concursoComConteudo(usuario.id, { data_prova: daquiA(60) });
    await assuntosNovos(usuario.id);
    await entrar(page, usuario.email, usuario.senha);
    await abrirPrimeiraAtividade(page, concursoId);

    // Explicação do assunto antes das questões
    await page.getByRole("button", { name: "Ver explicação do assunto (professor)" }).click();
    await page.getByText("Explicação do assunto (professor)").click();
    await expect(page.getByRole("heading", { name: "[SIMULADO] Material de estudo" })).toBeVisible();

    // Bateria: 10 questões inéditas de IA, identificadas como tal
    await page.getByRole("button", { name: "Começar a bateria de 10 questões" }).click();
    await expect(page.getByText("Questão 1 de 10")).toBeVisible();
    await expect(page.getByText("Inédita criada por IA para treino")).toBeVisible();
    await expect(page.getByText(/Não é questão oficial de prova/)).toBeVisible();
    await responderTodas(page, "ultima"); // gabarito simulado é A: errar tudo
    await page.getByRole("button", { name: "Finalizar bateria e ver o resultado" }).click();
    await expect(page.getByText("0 de 10")).toBeVisible();
    await expect(page.getByText(/abaixo de 60%/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Revisão das respostas" })).toBeVisible();
    await expect(page.getByText("Tipo de erro: Conceito não compreendido")).toBeVisible();

    // Recuperação: aula focada nos erros + nova bateria sem repetir questões
    const primeiraUrl = page.url();
    await page.getByRole("button", { name: "Fazer a recuperação deste assunto" }).click();
    await page.waitForURL((u) => u.href !== primeiraUrl && /\/atividades\//.test(u.pathname));
    await expect(page.getByText("Aula de recuperação · focada nos seus erros")).toBeVisible();
    await page.getByRole("button", { name: "Começar a bateria de 10 questões" }).click();
    await expect(page.getByText("Questão 1 de 10")).toBeVisible();
    await responderTodas(page, "primeira");
    await page.getByRole("button", { name: "Finalizar bateria e ver o resultado" }).click();
    await expect(page.getByText("Antes da recuperação: 0 de 10 (0%). Agora: 10 de 10 (100%). Você melhorou!")).toBeVisible();

    // A bateria da recuperação não repetiu nenhuma questão da original
    const { data: ativs } = await admin.from("atividades").select("id, origem_atividade_id").eq("user_id", usuario.id).not("origem_atividade_id", "is", null);
    const rec = ativs![0];
    const { data: q1 } = await admin.from("bateria_questoes").select("questao_id").eq("atividade_id", rec.origem_atividade_id!);
    const { data: q2 } = await admin.from("bateria_questoes").select("questao_id").eq("atividade_id", rec.id);
    expect(q1).toHaveLength(10);
    expect(q2).toHaveLength(10);
    const ids = new Set(q1!.map((x) => x.questao_id));
    expect(q2!.some((x) => ids.has(x.questao_id))).toBe(false);

    // O plano mostra o resultado e o desempenho foi atualizado
    await page.goto(`/concursos/${concursoId}/plano`);
    await expect(page.getByRole("link", { name: /^Ver resultado:/ }).first()).toBeVisible();
    const { data: desemp } = await admin.from("desempenho_assuntos").select("total_respondidas, total_acertos").eq("user_id", usuario.id);
    expect(desemp!.reduce((t, d) => t + d.total_respondidas, 0)).toBe(20);
  });

  test("abandona a bateria no meio e retoma depois, sem perder respostas", async ({ page, context }, info) => {
    test.skip(info.project.name !== "desktop");
    test.setTimeout(120_000);
    const concursoId = await concursoComConteudo(usuario.id, { data_prova: daquiA(60) });
    await assuntosNovos(usuario.id);
    await entrar(page, usuario.email, usuario.senha);
    await abrirPrimeiraAtividade(page, concursoId);
    const endereco = page.url();
    await page.getByRole("button", { name: "Começar a bateria de 10 questões" }).click();
    for (let i = 1; i <= 3; i++) {
      await expect(page.getByText(`Questão ${i} de 10`)).toBeVisible();
      await page.locator('input[name="resposta"]').first().check();
      await page.getByRole("button", { name: "Responder" }).click();
      await expect(page.getByText(/Você acertou!|Você errou\./)).toBeVisible();
      await page.getByRole("button", { name: "Próxima questão" }).click();
    }
    // Sai do sistema no meio da bateria e volta outro dia (nova sessão)
    await context.clearCookies();
    await entrar(page, usuario.email, usuario.senha);
    await page.goto(endereco);
    await expect(page.getByText("Questão 4 de 10")).toBeVisible();
    const { data: resp } = await admin.from("respostas").select("id").eq("user_id", usuario.id);
    expect(resp).toHaveLength(3);
    // A atividade não foi marcada como perdida nem penalizada
    const { data: ativ } = await admin.from("atividades").select("status").eq("id", endereco.split("/").at(-1)!).single();
    expect(ativ!.status).not.toBe("nao_realizada");
  });

  test("sem IA disponível: aviso claro e nada inventado", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop");
    const concursoId = await concursoComConteudo(usuario.id, { data_prova: daquiA(60) });
    await assuntosNovos(usuario.id);
    await admin.from("limites_uso").upsert({ user_id: usuario.id, max_chamadas_dia: 0 }, { onConflict: "user_id" });
    await entrar(page, usuario.email, usuario.senha);
    await abrirPrimeiraAtividade(page, concursoId);
    await page.getByRole("button", { name: "Começar a bateria de 10 questões" }).click();
    await expect(page.getByText(/Bateria incompleta: 0 de 10 questões\. Você atingiu o limite/)).toBeVisible();
    await expect(page.getByText(/Questão 1 de/)).toHaveCount(0);
    const { count } = await admin.from("bateria_questoes").select("id", { count: "exact", head: true }).eq("user_id", usuario.id);
    expect(count).toBe(0);
  });

  test("celular: questão cabe na tela; outra pessoa não abre a atividade", async ({ page, browser }, info) => {
    test.skip(info.project.name !== "celular");
    test.setTimeout(90_000);
    const concursoId = await concursoComConteudo(usuario.id, { data_prova: daquiA(60) });
    await entrar(page, usuario.email, usuario.senha);
    await abrirPrimeiraAtividade(page, concursoId);
    await page.getByRole("button", { name: "Começar a bateria de 10 questões" }).click();
    await expect(page.getByText("Questão 1 de 10")).toBeVisible();
    const largura = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(largura).toBeLessThanOrEqual(0);

    const outro = await novoUsuario("Intrusa");
    try {
      const ctx = await browser.newContext();
      const p2 = await ctx.newPage();
      await entrar(p2, outro.email, outro.senha);
      const r = await p2.goto(page.url());
      expect(r?.status()).toBe(404);
      await ctx.close();
    } finally {
      await removerUsuario(outro.id);
    }
  });
});
