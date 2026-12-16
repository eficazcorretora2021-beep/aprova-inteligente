import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, concursoExemplo, criarUsuario, removerUsuario, type Usuario } from "./ajuda";
import { montarArvore } from "@/lib/concursos/arvore";

let a: Usuario;
let b: Usuario;
let concursoA: string;
const pdf = readFileSync("tests/fixtures/pdfs/edital-valido.pdf");

beforeAll(async () => {
  [a, b] = await Promise.all([criarUsuario("Ana"), criarUsuario("Bruno")]);
  const c = await a.cliente.from("concursos").insert(concursoExemplo()).select().single();
  concursoA = c.data!.id;
});

afterAll(async () => {
  await admin.storage.from("editais").remove([`${a.id}/${concursoA}/x.pdf`]);
  await Promise.all([removerUsuario(a.id), removerUsuario(b.id)]);
});

describe("armazenamento privado dos editais", () => {
  it("dono envia e baixa o próprio PDF", async () => {
    const up = await a.cliente.storage.from("editais").upload(`${a.id}/${concursoA}/x.pdf`, pdf, { contentType: "application/pdf" });
    expect(up.error).toBeNull();
    const down = await a.cliente.storage.from("editais").download(`${a.id}/${concursoA}/x.pdf`);
    expect(down.error).toBeNull();
  });

  it("outro usuário não baixa, não lista e não apaga o PDF", async () => {
    const down = await b.cliente.storage.from("editais").download(`${a.id}/${concursoA}/x.pdf`);
    expect(down.data).toBeNull();
    const lista = await b.cliente.storage.from("editais").list(`${a.id}/${concursoA}`);
    expect(lista.data ?? []).toEqual([]);
    await b.cliente.storage.from("editais").remove([`${a.id}/${concursoA}/x.pdf`]);
    const ainda = await a.cliente.storage.from("editais").download(`${a.id}/${concursoA}/x.pdf`);
    expect(ainda.error).toBeNull();
  });

  it("outro usuário não grava na pasta de outra pessoa", async () => {
    const up = await b.cliente.storage.from("editais").upload(`${a.id}/${concursoA}/intruso.pdf`, pdf, { contentType: "application/pdf" });
    expect(up.error).not.toBeNull();
  });

  it("visitante sem login não baixa", async () => {
    const { anonimo } = await import("./ajuda");
    const down = await anonimo().storage.from("editais").download(`${a.id}/${concursoA}/x.pdf`);
    expect(down.data).toBeNull();
  });

  it("bucket recusa arquivo que não é PDF", async () => {
    const up = await a.cliente.storage
      .from("editais")
      .upload(`${a.id}/${concursoA}/pagina.html`, Buffer.from("<html></html>"), { contentType: "text/html" });
    expect(up.error).not.toBeNull();
  });
});

describe("salvar conteúdo programático", () => {
  const editar = (assuntosPt: string) =>
    montarArvore([
      { nome: "Língua Portuguesa", qtd: "15", peso: "2", assuntos: assuntosPt },
      { nome: "Matemática", qtd: "", peso: "", assuntos: "Porcentagem\nRegra de três" },
    ]);

  it("grava disciplinas, assuntos e subassuntos", async () => {
    const r = editar("Crase\nConcordância\n- Verbal\n- Nominal");
    if (!r.ok) throw new Error(r.erro);
    const { error } = await a.cliente.rpc("salvar_conteudo_programatico", { p_concurso: concursoA, p_arvore: r.arvore });
    expect(error).toBeNull();
    const { data } = await a.cliente.from("disciplinas").select("nome, qtd_questoes_prevista, peso, assuntos(nome, parent_id)").eq("concurso_id", concursoA).order("ordem");
    expect(data!.map((d) => d.nome)).toEqual(["Língua Portuguesa", "Matemática"]);
    expect(data![0].qtd_questoes_prevista).toBe(15);
    expect(data![0].assuntos).toHaveLength(4);
    expect(data![0].assuntos.filter((x) => x.parent_id).length).toBe(2);
  });

  it("ao editar de novo, mantém os ids dos assuntos que continuam (histórico preservado)", async () => {
    const { data: antes } = await a.cliente.from("assuntos").select("id, chave").eq("chave", "crase").single();
    const r = editar("Crase\nPontuação");
    if (!r.ok) throw new Error(r.erro);
    await a.cliente.rpc("salvar_conteudo_programatico", { p_concurso: concursoA, p_arvore: r.arvore });
    const { data: depois } = await a.cliente.from("assuntos").select("id").eq("chave", "crase").single();
    expect(depois!.id).toBe(antes!.id);
    const { data: removido } = await a.cliente.from("assuntos").select("id").eq("chave", "concordancia");
    expect(removido).toEqual([]);
  });

  it("outro usuário não salva conteúdo no concurso de outra pessoa", async () => {
    const r = editar("Invasão");
    if (!r.ok) throw new Error(r.erro);
    const { error } = await b.cliente.rpc("salvar_conteudo_programatico", { p_concurso: concursoA, p_arvore: r.arvore });
    expect(error?.message).toMatch(/não encontrado/);
    const { data } = await admin.from("assuntos").select("id").eq("chave", "invasao");
    expect(data).toEqual([]);
  });

  it("registra a operação no histórico", async () => {
    const { data } = await a.cliente.from("registro_operacoes").select("acao").eq("acao", "conteudo_programatico_salvo");
    expect(data!.length).toBeGreaterThanOrEqual(2);
  });
});
