import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, anonimo, concursoExemplo, criarUsuario, removerUsuario, type Usuario } from "./ajuda";

let a: Usuario;
let b: Usuario;
let concursoA: string;
let concursoB: string;
let provaA: string;
let questaoA: string;
let disciplinaA: string;
const pdf = readFileSync("tests/fixtures/pdfs/edital-valido.pdf");
const caminho = () => `${a.id}/${provaA}/prova.pdf`;

const questao = (dono: string, cp: string, extra: Record<string, unknown> = {}) => ({
  owner_user_id: dono,
  origem: "oficial",
  concurso_prova_id: cp,
  disciplina_chave: "portugues",
  assunto_chave: "crase",
  tipo: "certo_errado",
  enunciado: "Enunciado de teste",
  content_hash: Math.random().toString(16).slice(2),
  ...extra,
});

beforeAll(async () => {
  [a, b] = await Promise.all([criarUsuario("Ana"), criarUsuario("Bruno")]);
  concursoA = (await a.cliente.from("concursos").insert(concursoExemplo()).select().single()).data!.id;
  concursoB = (await b.cliente.from("concursos").insert(concursoExemplo()).select().single()).data!.id;
  disciplinaA = (await a.cliente.from("disciplinas").insert({ concurso_id: concursoA, nome: "Português", chave: "portugues" }).select().single()).data!.id;
  const cp = await a.cliente
    .from("concurso_provas")
    .insert({ concurso_id: concursoA, nome: "Prova 2023", ano: 2023, relevancia: 4, status: "confirmada" })
    .select()
    .single();
  expect(cp.error).toBeNull();
  provaA = cp.data!.id;
  const q = await admin.from("questoes").insert(questao(a.id, provaA)).select().single();
  expect(q.error).toBeNull();
  questaoA = q.data!.id;
});

afterAll(async () => {
  await admin.storage.from("provas").remove([caminho()]);
  await Promise.all([removerUsuario(a.id), removerUsuario(b.id)]);
});

describe("PDFs de provas são privados", () => {
  it("dono envia e baixa", async () => {
    expect((await a.cliente.storage.from("provas").upload(caminho(), pdf, { contentType: "application/pdf" })).error).toBeNull();
    expect((await a.cliente.storage.from("provas").download(caminho())).error).toBeNull();
  });
  it("outra pessoa e visitante não baixam nem gravam", async () => {
    expect((await b.cliente.storage.from("provas").download(caminho())).data).toBeNull();
    expect((await anonimo().storage.from("provas").download(caminho())).data).toBeNull();
    const up = await b.cliente.storage.from("provas").upload(`${a.id}/${provaA}/intruso.pdf`, pdf, { contentType: "application/pdf" });
    expect(up.error).not.toBeNull();
  });
  it("bucket recusa arquivo que não é PDF", async () => {
    const up = await a.cliente.storage.from("provas").upload(`${a.id}/${provaA}/x.html`, Buffer.from("<html/>"), { contentType: "text/html" });
    expect(up.error).not.toBeNull();
  });
});

describe("provas anteriores isoladas por usuário", () => {
  it("outra pessoa não vê a prova nem as questões extraídas", async () => {
    expect((await b.cliente.from("concurso_provas").select("id").eq("id", provaA)).data).toEqual([]);
    expect((await b.cliente.from("questoes").select("id").eq("id", questaoA)).data).toEqual([]);
  });
  it("outra pessoa não liga prova ao concurso dela usando o concurso de outra", async () => {
    const r = await b.cliente.from("concurso_provas").insert({ concurso_id: concursoA, nome: "x", relevancia: 1 });
    expect(r.error).not.toBeNull();
  });
  it("outra pessoa não registra arquivo na prova de outra", async () => {
    const r = await b.cliente.from("prova_arquivos").insert({
      concurso_prova_id: provaA, tipo: "prova", storage_path: "x", nome_arquivo: "x.pdf", sha256: "a".repeat(64),
    });
    expect(r.error).not.toBeNull();
  });
  it("usuário comum não grava questão marcada como oficial", async () => {
    const r = await a.cliente.from("questoes").insert(questao(a.id, provaA));
    expect(r.error).not.toBeNull();
  });
  it("questão oficial sem prova de origem é recusada", async () => {
    const r = await admin.from("questoes").insert(questao(a.id, provaA, { concurso_prova_id: null }));
    expect(r.error).not.toBeNull();
  });
  it("questão não pode apontar para prova de outro dono", async () => {
    const r = await admin.from("questoes").insert(questao(b.id, provaA));
    expect(r.error?.message).toContain("não pertence");
  });
});

describe("classificação e análise", () => {
  it("dono classifica a própria questão", async () => {
    const r = await a.cliente.from("questao_assuntos").insert({ questao_id: questaoA, concurso_id: concursoA, disciplina_id: disciplinaA, metodo: "usuario" });
    expect(r.error).toBeNull();
  });
  it("outra pessoa não classifica questão que não enxerga", async () => {
    const r = await b.cliente.from("questao_assuntos").insert({ questao_id: questaoA, concurso_id: concursoB, metodo: "usuario" });
    expect(r.error).not.toBeNull();
  });
  it("outra pessoa não usa disciplina de outra", async () => {
    const qB = (await admin.from("questoes").insert(questao(b.id, null as unknown as string, { origem: "adaptada", concurso_prova_id: null })).select().single()).data!;
    const r = await b.cliente.from("questao_assuntos").insert({ questao_id: qB.id, concurso_id: concursoB, disciplina_id: disciplinaA, metodo: "usuario" });
    expect(r.error).not.toBeNull();
  });
  it("análise só é vista pelo dono", async () => {
    const ins = await a.cliente.from("analises_incidencia").insert({ concurso_id: concursoA, total_provas: 1, total_questoes: 1, confianca: "baixa", resultado: {} });
    expect(ins.error).toBeNull();
    expect((await a.cliente.from("analises_incidencia").select("id").eq("concurso_id", concursoA)).data).toHaveLength(1);
    expect((await b.cliente.from("analises_incidencia").select("id").eq("concurso_id", concursoA)).data).toEqual([]);
    const intruso = await b.cliente.from("analises_incidencia").insert({ concurso_id: concursoA, total_provas: 0, total_questoes: 0, confianca: "sem_dados", resultado: {} });
    expect(intruso.error).not.toBeNull();
  });
  it("remover a prova apaga as questões e classificações dela", async () => {
    expect((await a.cliente.from("concurso_provas").delete().eq("id", provaA)).error).toBeNull();
    expect((await admin.from("questoes").select("id").eq("id", questaoA)).data).toEqual([]);
    expect((await admin.from("questao_assuntos").select("id").eq("questao_id", questaoA)).data).toEqual([]);
  });
});
