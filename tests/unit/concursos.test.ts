import { describe, expect, it } from "vitest";
import { esquemaConcurso } from "@/lib/concursos/validacao";
import { montarArvore, paraEditavel } from "@/lib/concursos/arvore";
import { diasEntre, formatarData, hojeBrasil } from "@/lib/datas";

const base = {
  nome: "Prefeitura X", orgao: "", estado: "SP", municipio: "", cargo: "Agente", banca_nome: "",
  numero_edital: "", data_publicacao_edital: "", data_prova: "2027-05-10", link_edital: "",
  horas_por_dia: "2.5", dias_semana: ["1", "3", "5", "1"], horario_preferencial: "noite",
  nivel_inicial: "iniciante", ja_estudou: "", data_inicio: "2027-01-10",
};

describe("cadastro do concurso", () => {
  it("aceita dados válidos e normaliza campos vazios e dias repetidos", () => {
    const r = esquemaConcurso.parse(base);
    expect(r.orgao).toBeNull();
    expect(r.horas_por_dia).toBe(2.5);
    expect(r.dias_semana).toEqual([1, 3, 5]);
    expect(r.ja_estudou).toBe(false);
  });
  it("permite concurso sem data de prova", () => {
    expect(esquemaConcurso.parse({ ...base, data_prova: "" }).data_prova).toBeNull();
  });
  it.each([
    ["sem cargo", { cargo: " " }, "cargo"],
    ["sem dias", { dias_semana: [] }, "dias_semana"],
    ["horas zero", { horas_por_dia: "0" }, "horas_por_dia"],
    ["horas demais", { horas_por_dia: "20" }, "horas_por_dia"],
    ["link perigoso", { link_edital: "javascript:alert(1)" }, "link_edital"],
    ["estado inexistente", { estado: "XX" }, "estado"],
    ["prova antes do início", { data_prova: "2027-01-01" }, "data_prova"],
  ])("rejeita %s", (_, alt, campo) => {
    const r = esquemaConcurso.safeParse({ ...base, ...alt });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues.some((i) => i.path[0] === campo)).toBe(true);
  });
});

describe("edição da árvore do edital", () => {
  it("converte linhas em assuntos e '-' em subassuntos", () => {
    const r = montarArvore([{ nome: "Português", qtd: "10", peso: "1,5", assuntos: "Crase\n- Casos proibidos\n\nPontuação\n  - Vírgula" }], ["Português"]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.arvore[0]).toMatchObject({ nome: "Português", chave: "portugues", qtd_questoes: 10, peso: 1.5, origem: "edital" });
    expect(r.arvore[0].assuntos.map((a) => [a.nome, a.subassuntos.map((s) => s.nome)])).toEqual([
      ["Crase", ["Casos proibidos"]],
      ["Pontuação", ["Vírgula"]],
    ]);
  });
  it("marca disciplina incluída pelo candidato", () => {
    const r = montarArvore([{ nome: "Atualidades", qtd: "", peso: "", assuntos: "Política" }], ["Português"]);
    expect(r.ok && r.arvore[0].origem).toBe("usuario");
  });
  it("recusa disciplina sem nome, repetida ou número inválido", () => {
    expect(montarArvore([{ nome: "", qtd: "", peso: "", assuntos: "" }]).ok).toBe(false);
    expect(montarArvore([{ nome: "Português", qtd: "", peso: "", assuntos: "" }, { nome: "portugues", qtd: "", peso: "", assuntos: "" }]).ok).toBe(false);
    expect(montarArvore([{ nome: "X", qtd: "abc", peso: "", assuntos: "" }]).ok).toBe(false);
    expect(montarArvore("não é lista").ok).toBe(false);
  });
  it("ida e volta: leitura do edital → tela → árvore", () => {
    const tela = paraEditavel([{ nome: "Matemática", qtdQuestoes: 10, peso: null, assuntos: [{ nome: "Frações", subassuntos: ["Soma"] }] }]);
    const r = montarArvore(tela);
    expect(r.ok && r.arvore[0].assuntos[0]).toMatchObject({ nome: "Frações", subassuntos: [{ nome: "Soma", chave: "soma" }] });
  });
});

describe("datas (cálculo sem IA)", () => {
  it("dias restantes", () => {
    expect(diasEntre("2027-01-01", "2027-01-31")).toBe(30);
    expect(diasEntre("2027-02-28", "2027-03-01")).toBe(1);
    expect(diasEntre("2027-03-10", "2027-03-09")).toBe(-1);
  });
  it("hoje no fuso de Brasília", () => {
    expect(hojeBrasil(new Date("2027-01-01T02:00:00Z"))).toBe("2026-12-31");
  });
  it("formata data", () => expect(formatarData("2027-04-25")).toBe("25/04/2027"));
});
