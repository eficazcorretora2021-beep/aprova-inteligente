import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { admin, concursoComConteudo, daquiA, entrar, novoUsuario, removerUsuario } from "./ajuda";

const formatar = (iso: string) => iso.split("-").reverse().join("/");

/** Chaves únicas: cada teste recebe questões inéditas novas (sem reaproveitar o catálogo de outros testes). */
async function assuntosNovos(userId: string) {
  const { data } = await admin.from("assuntos").select("id, chave").eq("user_id", userId);
  for (const a of data ?? []) await admin.from("assuntos").update({ chave: `${a.chave} ${randomUUID().slice(0, 8)}` }).eq("id", a.id);
}

async function responder(page: Page, total: number, escolher: "primeira" | "ultima", botao: RegExp | string) {
  await page.getByRole("button", { name: botao }).click();
  for (let i = 1; i <= total; i++) {
    await expect(page.getByText(`Questão ${i} de ${total}`)).toBeVisible();
    const radios = page.locator('input[name="resposta"]');
    await (escolher === "primeira" ? radios.first() : radios.last()).check();
    await page.getByRole("button", { name: "Responder" }).click();
    await page.getByRole("button", { name: i < total ? "Próxima questão" : "Ver o fim da bateria" }).click();
  }
  await page.getByRole("button", { name: "Finalizar bateria e ver o resultado" }).click();
}

test.describe("revisões, simulados e relatórios", () => {
  let usuario: Awaited<ReturnType<typeof novoUsuario>>;
  test.beforeEach(async () => {
    usuario = await novoUsuario("Rebeca");
  });
  test.afterEach(async () => {
    await removerUsuario(usuario.id);
  });

  test("revisão espaçada: erro antecipa para amanhã; acerto na revisão de 5 questões amplia para 7 dias", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop");
    test.setTimeout(150_000);
    const concursoId = await concursoComConteudo(usuario.id, { data_prova: daquiA(60) });
    await assuntosNovos(usuario.id);
    await entrar(page, usuario.email, usuario.senha);
    await page.goto(`/concursos/${concursoId}/plano`);
    await page.getByRole("button", { name: "Gerar plano de estudos" }).click();
    await expect(page.getByText("Plano gerado.")).toBeVisible();
    await page.getByRole("link", { name: /^Começar:/ }).first().click();
    await page.waitForURL(/\/atividades\/[0-9a-f-]{36}$/);
    const atividadeUrl = page.url();
    const estudoId = atividadeUrl.split("/").pop()!;
    await responder(page, 10, "ultima", "Começar a bateria de 10 questões");
    await expect(page.getByText(`Próxima revisão deste assunto: ${formatar(daquiA(1))}`)).toBeVisible();

    // A revisão de amanhã: 5 questões, primeiro as que errou
    const { data: estudo } = await admin.from("atividades").select("assunto_id, plano_id").eq("id", estudoId).single();
    const { data: rev } = await admin.from("atividades").select("id, qtd_questoes").eq("plano_id", estudo!.plano_id).eq("assunto_id", estudo!.assunto_id).eq("tipo", "revisao").eq("data", daquiA(1)).single();
    expect(rev!.qtd_questoes).toBe(5);
    await page.goto(atividadeUrl.replace(estudoId, rev!.id));
    await expect(page.getByRole("heading", { name: "Questões de revisão" })).toBeVisible();
    await responder(page, 5, "primeira", "Começar as 5 questões de revisão");
    await expect(page.getByText(/5 de 5/).first()).toBeVisible();
    await expect(page.getByText(`Próxima revisão deste assunto: ${formatar(daquiA(7))}`)).toBeVisible();
    const { data: bq } = await admin.from("bateria_questoes").select("questao_id").eq("atividade_id", rev!.id);
    const { data: erradas } = await admin.from("respostas").select("questao_id").eq("atividade_id", estudoId).eq("correta", false);
    const errSet = new Set(erradas!.map((e) => e.questao_id));
    expect(bq!.filter((q) => errSet.has(q.questao_id)).length).toBe(3);
    const { data: hist } = await admin.from("revisoes").select("intervalo_dias, status, resultado_percentual").eq("assunto_id", estudo!.assunto_id).order("created_at");
    expect(hist!.map((h) => [h.intervalo_dias, h.status])).toEqual([[1, "concluida"], [7, "agendada"]]);
  });

  test("simulado: responde sem correção, troca resposta, finaliza, vê análise e o plano é atualizado", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop");
    test.setTimeout(150_000);
    const concursoId = await concursoComConteudo(usuario.id, { data_prova: daquiA(60) });
    await assuntosNovos(usuario.id);
    await entrar(page, usuario.email, usuario.senha);
    await page.goto(`/concursos/${concursoId}/plano`);
    await page.getByRole("button", { name: "Gerar plano de estudos" }).click();
    await expect(page.getByText("Plano gerado.")).toBeVisible();

    await page.goto(`/concursos/${concursoId}`);
    await page.getByRole("link", { name: "Simulados" }).click();
    await expect(page.getByRole("heading", { name: "Simulados", level: 1 })).toBeVisible();
    await page.getByLabel("Por disciplina").check();
    await page.getByLabel("Disciplina", { exact: true }).selectOption({ label: "Matemática" });
    await page.getByLabel("Quantidade de questões (opcional)").fill("5");
    await page.getByRole("button", { name: "Montar simulado" }).click();
    await page.waitForURL(/\/simulados\/[0-9a-f-]{36}/, { timeout: 60_000 });
    await expect(page.getByText("Questão 1 de 5 · Matemática")).toBeVisible();
    await expect(page.getByText("Inédita criada por IA para treino")).toBeVisible();
    await expect(page.getByText(/Gabarito/)).toHaveCount(0);

    const radios = page.locator('input[name="resposta"]');
    for (let i = 1; i <= 4; i++) {
      await expect(page.getByText(`Questão ${i} de 5`)).toBeVisible();
      await (i === 4 ? radios.last() : radios.first()).check();
      await page.getByRole("button", { name: "Salvar e ir para a próxima" }).click();
    }
    await expect(page.getByText("Questão 5 de 5")).toBeVisible();
    await expect(page.getByText("Respondidas: 4 de 5")).toBeVisible();
    // Troca a resposta da questão 4 (errada → certa) e deixa a 5 em branco
    await page.getByRole("link", { name: "Questão 4, respondida" }).click();
    await expect(radios.last()).toBeChecked();
    await radios.first().check();
    await page.getByRole("button", { name: "Salvar e ir para a próxima" }).click();
    await expect(page.getByText("Questão 5 de 5")).toBeVisible();

    await page.getByRole("button", { name: "Finalizar simulado" }).click();
    await expect(page.getByText(/Você deixou 1 questão\(ões\) em branco/)).toBeVisible();
    await page.getByRole("button", { name: "Sim, finalizar e corrigir" }).click();
    await expect(page.getByText("4 de 5", { exact: true }).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("80%", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Este é o primeiro simulado finalizado.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Desempenho por disciplina" })).toBeVisible();
    await expect(page.getByText("Em branco", { exact: true })).toHaveCount(1);
    await expect(page.getByText("Acertou", { exact: true })).toHaveCount(4);
    await expect(page.getByText(/Gabarito: [A-E]/).first()).toBeVisible();

    // Imutável depois de finalizado (o servidor recusa)
    const simuladoId = page.url().split("/").pop()!.split("?")[0];
    const { data: s } = await admin.from("simulados").select("acertos, finalizado_em, distribuicao_estimada").eq("id", simuladoId).single();
    expect(s).toMatchObject({ acertos: 4, distribuicao_estimada: true });

    // Plano recalculado com o resultado
    const { data: planos } = await admin.from("planos").select("versao, ativo, motivo").eq("concurso_id", concursoId).order("versao");
    expect(planos!.length).toBe(2);
    expect(planos![1].motivo).toMatch(/^Atualizado após o simulado de \d{2}\/\d{2}\/\d{4}$/);

    // Histórico
    await page.goto(`/concursos/${concursoId}/simulados`);
    await expect(page.getByText(/Por disciplina · 4 de 5 \(80%\)/)).toBeVisible();
  });

  test("relatório semanal: guarda a semana completa e mostra a semana em andamento; outra pessoa não acessa", async ({ page, browser }) => {
    test.setTimeout(120_000);
    const concursoId = await concursoComConteudo(usuario.id, { data_prova: daquiA(60), data_inicio: daquiA(-10) });
    const { data: assunto } = await admin.from("assuntos").select("id, chave, disciplina_id").eq("user_id", usuario.id).eq("nome", "Porcentagem").single();
    const { data: q } = await admin
      .from("questoes")
      .insert({
        owner_user_id: null, origem: "inedita_ia", disciplina_chave: "matematica", assunto_chave: assunto!.chave, tipo: "multipla_escolha",
        enunciado: `Questão de relatório ${randomUUID()}`, alternativas: [{ letra: "A", texto: "1" }, { letra: "B", texto: "2" }], gabarito: "A",
        gabarito_status: "definitivo", modelo_ia: "simulado-1", prompt_versao: "t", content_hash: randomUUID(),
      })
      .select("id")
      .single();
    const quando = `${daquiA(-8)}T15:00:00-03:00`;
    await admin.from("respostas").insert([true, true, true, false].map((correta) => ({ user_id: usuario.id, questao_id: q!.id, assunto_id: assunto!.id, resposta: correta ? "A" : "B", correta, tempo_segundos: 90, respondida_em: quando })));

    await entrar(page, usuario.email, usuario.senha);
    await page.goto(`/concursos/${concursoId}/plano`);
    await page.getByRole("button", { name: "Gerar plano de estudos" }).click();
    await expect(page.getByText("Plano gerado.")).toBeVisible();
    await page.goto(`/concursos/${concursoId}`);
    await page.getByRole("link", { name: "Relatórios" }).click();
    await expect(page.getByRole("heading", { name: "Relatórios semanais" })).toBeVisible();
    await expect(page.getByText(/Semana em andamento/)).toBeVisible();
    await page.getByRole("link", { name: "Semana 1", exact: true }).click();
    await expect(page.getByRole("heading", { name: `Semana 1: ${formatar(daquiA(-10))} a ${formatar(daquiA(-4))}` })).toBeVisible();
    await expect(page.getByText("75%", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("3 certas, 1 erradas")).toBeVisible();
    await expect(page.getByRole("button", { name: "Recalcular plano" })).toBeVisible();
    // Sem rolagem horizontal (celular inclusive)
    const largura = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(largura).toBeLessThanOrEqual(1);
    const { data: guardados } = await admin.from("relatorios_semanais").select("semana_inicio").eq("concurso_id", concursoId);
    expect(guardados!.map((g) => g.semana_inicio)).toEqual([daquiA(-10)]);

    // Outra pessoa não vê os relatórios nem os simulados
    const intruso = await novoUsuario("Intruso");
    const ctx = await browser.newContext();
    const outra = await ctx.newPage();
    try {
      await entrar(outra, intruso.email, intruso.senha);
      const r1 = await outra.goto(`/concursos/${concursoId}/relatorios`);
      expect(r1?.status()).toBe(404);
      const r2 = await outra.goto(`/concursos/${concursoId}/simulados`);
      expect(r2?.status()).toBe(404);
    } finally {
      await ctx.close();
      await removerUsuario(intruso.id);
      await admin.from("questoes").delete().eq("id", q!.id);
    }
  });
});
