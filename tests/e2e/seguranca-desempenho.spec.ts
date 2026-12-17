import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { admin, concursoComConteudo, daquiA, entrar, novoUsuario, removerUsuario } from "./ajuda";

test.describe("segurança, LGPD e desempenho", () => {
  let usuario: Awaited<ReturnType<typeof novoUsuario>>;
  let outro: Awaited<ReturnType<typeof novoUsuario>>;
  test.beforeEach(async () => {
    [usuario, outro] = await Promise.all([novoUsuario("Rebeca"), novoUsuario("Outra Pessoa")]);
  });
  test.afterEach(async () => {
    await Promise.all([removerUsuario(usuario.id), removerUsuario(outro.id)]);
  });

  test("cabeçalhos de segurança e nenhum segredo no código do navegador", async ({ request }) => {
    const r = await request.get("/entrar");
    const h = r.headers();
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["content-security-policy"]).toContain("object-src 'none'");
    expect(h["content-security-policy"]).not.toContain("unsafe-eval");
    expect(h["strict-transport-security"]).toContain("max-age=");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-powered-by"]).toBeUndefined();

    // Arquivos enviados ao navegador não contêm chaves secretas nem nomes de variáveis secretas
    const pasta = ".next/static";
    const arquivos: string[] = [];
    const andar = (d: string) => readdirSync(d).forEach((n) => (statSync(join(d, n)).isDirectory() ? andar(join(d, n)) : arquivos.push(join(d, n))));
    andar(pasta);
    const segredos = [process.env.SUPABASE_SECRET_KEY, "SUPABASE_SECRET_KEY", "GEMINI_API_KEY", "YOUTUBE_API_KEY", "TAVILY_API_KEY", "BRAVE_SEARCH_API_KEY"].filter(Boolean) as string[];
    for (const a of arquivos.filter((f) => f.endsWith(".js"))) {
      const conteudo = readFileSync(a, "utf8");
      for (const s of segredos) expect(conteudo.includes(s), `${s} em ${a}`).toBe(false);
    }
  });

  test("baixar meus dados traz só os dados da própria pessoa; sem sessão é recusado", async ({ page, request }) => {
    const semSessao = await request.get("/conta/exportar", { maxRedirects: 0 });
    expect(semSessao.status()).not.toBe(200);
    expect(await semSessao.text()).not.toContain("\"dados\"");
    await concursoComConteudo(usuario.id, { nome: "Concurso da Rebeca" });
    await concursoComConteudo(outro.id, { nome: "Concurso de Outra Pessoa" });
    await entrar(page, usuario.email, usuario.senha);
    await page.goto("/conta");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Baixar meus dados" }).click()]);
    expect(download.suggestedFilename()).toMatch(/^aprova-inteligente-meus-dados-\d{4}-\d{2}-\d{2}\.json$/);
    const texto = readFileSync((await download.path())!, "utf8");
    const json = JSON.parse(texto);
    expect(texto).toContain("Concurso da Rebeca");
    expect(texto).not.toContain("Concurso de Outra Pessoa");
    expect(texto).not.toContain(outro.id);
    expect(json.dados.assuntos).toHaveLength(8);
  });

  test("painel de consumo mostra uso, limites e custo sem inventar valores", async ({ page }) => {
    const ins = await admin.from("uso_ia").insert([
      { user_id: usuario.id, operacao: "explicar_erro", provedor: "gemini", modelo: "gemini-teste", tokens_entrada: 1200, tokens_saida: 300, custo_estimado_usd: 0, duracao_ms: 1500 },
      { user_id: usuario.id, operacao: "explicar_erro", provedor: "gemini", modelo: "gemini-teste", reaproveitado_cache: true, custo_estimado_usd: 0 },
      { user_id: usuario.id, operacao: "busca_youtube", provedor: "youtube", erro: "falha de teste" },
      { user_id: outro.id, operacao: "gerar_questoes", provedor: "gemini", modelo: "modelo-da-outra", custo_estimado_usd: 0 },
    ], { defaultToNull: false });
    expect(ins.error).toBeNull();
    await entrar(page, usuario.email, usuario.senha);
    await page.goto("/conta");
    await page.getByRole("link", { name: "Consumo de IA" }).click();
    await expect(page.getByRole("heading", { name: "Consumo de IA e serviços externos" })).toBeVisible();
    const resumo = page.getByLabel("Resumo do consumo");
    await expect(resumo.getByText("33,3%")).toBeVisible();
    await expect(page.getByRole("rowheader", { name: "Professor: explicação do erro" })).toBeVisible();
    await expect(page.getByRole("rowheader", { name: "Pesquisa no YouTube" })).toBeVisible();
    await expect(page.getByText("1.200 / 300").first()).toBeVisible();
    await expect(page.getByText("não informado pelo provedor").first()).toBeVisible();
    await expect(page.getByRole("progressbar", { name: "Pedidos novos ao professor com IA" })).toHaveAttribute("aria-valuenow", "1");
    await expect(page.getByText("modelo-da-outra")).toHaveCount(0);
  });

  test("desempenho: telas principais com plano gerado abrem rápido", async ({ page }) => {
    test.setTimeout(120_000);
    const id = await concursoComConteudo(usuario.id, { data_prova: daquiA(120), data_inicio: daquiA(0) });
    await entrar(page, usuario.email, usuario.senha);
    await page.goto(`/concursos/${id}/plano`);
    await page.getByRole("button", { name: "Gerar plano de estudos" }).click();
    await expect(page.getByText("Plano gerado.")).toBeVisible();
    const telas = ["/painel", `/concursos/${id}`, `/concursos/${id}/plano`, `/concursos/${id}/simulados`, `/concursos/${id}/relatorios`, "/conta/consumo"];
    const tempos: Record<string, number> = {};
    for (const t of telas) {
      await page.goto(t); // aquecimento
      const inicio = Date.now();
      const r = await page.goto(t, { waitUntil: "load" });
      tempos[t.replace(id, ":id")] = Date.now() - inicio;
      expect(r?.status(), t).toBe(200);
    }
    console.log("Tempos de carregamento (ms):", JSON.stringify(tempos));
    for (const [t, ms] of Object.entries(tempos)) expect(ms, t).toBeLessThan(3000);
  });
});
