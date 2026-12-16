import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extrairQuestoes } from "@/lib/provas/extrair-questoes";
import { combinarGabarito, lerGabarito } from "@/lib/provas/gabarito";
import { casarDisciplina, classificarQuestao } from "@/lib/provas/classificar";
import { calcularRelevancia, selecionarProvas } from "@/lib/provas/relevancia";

const ler = (n: string) => readFileSync(`tests/fixtures/provas/${n}`, "utf8");

describe("extração de questões", () => {
  const { questoes, avisos } = extrairQuestoes(ler("prova-a.txt"));

  it("separa as 8 questões numeradas", () => {
    expect(questoes.map((q) => q.numero)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(avisos).toEqual([]);
  });

  it("lê 5 alternativas por questão, inclusive duas na mesma linha não quebra a contagem", () => {
    expect(questoes[0].alternativas.map((a) => a.letra)).toEqual(["A", "B", "C", "D", "E"]);
    expect(questoes[0].alternativas[1].texto).toBe("atender com cortesia.");
    expect(questoes[4].tipo).toBe("multipla_escolha");
  });

  it("junta enunciados que quebram em várias linhas", () => {
    expect(questoes[4].enunciado).toMatch(/farão o mesmo muro em$/);
  });

  it("guarda a disciplina da seção e ignora 'TEXTO I' como seção", () => {
    expect(questoes.map((q) => q.secao)).toEqual([
      "LÍNGUA PORTUGUESA", "LÍNGUA PORTUGUESA", "LÍNGUA PORTUGUESA",
      "MATEMÁTICA", "MATEMÁTICA", "MATEMÁTICA",
      "NOÇÕES DE INFORMÁTICA", "NOÇÕES DE INFORMÁTICA",
    ]);
  });

  it("não confunde números no texto (R$ 200,00, 15%) com novas questões", () => {
    expect(questoes[3].enunciado).toContain("R$ 200,00");
  });

  it("prova de certo/errado: itens sem alternativas", () => {
    const r = extrairQuestoes(ler("prova-cebraspe.txt"));
    expect(r.questoes).toHaveLength(3);
    expect(r.questoes.every((q) => q.tipo === "certo_errado")).toBe(true);
    expect(r.questoes[2].secao).toBe("RACIOCÍNIO LÓGICO");
  });

  it("avisa quando não há questões", () => {
    expect(extrairQuestoes("Texto qualquer sem numeração").avisos[0]).toMatch(/Não encontramos/);
  });
});

describe("gabarito", () => {
  const p = lerGabarito(ler("gabarito-preliminar.txt"));
  const d = lerGabarito(ler("gabarito-definitivo.txt"));

  it("lê pares número-letra e tabelas em duas linhas", () => {
    expect([...p.entries()].length).toBe(8);
    expect(p.get(8)).toBe("D");
    expect(d.get(7)).toBe("ANULADA");
    expect(d.get(8)).toBe("A");
  });

  it("definitivo prevalece e divergência é registrada", () => {
    expect(combinarGabarito(1, p, d)).toEqual({ resposta: "B", status: "definitivo", observacao: null });
    expect(combinarGabarito(8, p, d)).toMatchObject({ resposta: "A", status: "divergente", observacao: expect.stringMatching(/preliminar D, definitivo A/) });
    expect(combinarGabarito(7, p, d)).toMatchObject({ resposta: null, status: "anulada" });
  });

  it("só preliminar: usa e sinaliza; sem gabarito: não inventa", () => {
    expect(combinarGabarito(3, p, undefined)).toMatchObject({ resposta: "C", status: "preliminar" });
    expect(combinarGabarito(3)).toEqual({ resposta: null, status: "desconhecido", observacao: null });
  });

  it("lê formatos variados", () => {
    const g = lerGabarito("Questão 1: A\n2) C\n3.E\n4 - anulada\n5-*");
    expect(Object.fromEntries(g)).toEqual({ 1: "A", 2: "C", 3: "E", 4: "ANULADA", 5: "ANULADA" });
  });
});

describe("classificação das questões nos assuntos do edital", () => {
  const disciplinas = [
    { id: "pt", nome: "Língua Portuguesa" },
    { id: "mat", nome: "Matemática" },
    { id: "inf", nome: "Noções de Informática" },
  ];
  const assuntos = [
    { id: "interp", disciplinaId: "pt", nome: "Compreensão e interpretação de textos" },
    { id: "crase", disciplinaId: "pt", nome: "Emprego do sinal indicativo de crase" },
    { id: "conc", disciplinaId: "pt", nome: "Concordância verbal e nominal" },
    { id: "porc", disciplinaId: "mat", nome: "Porcentagem" },
    { id: "regra", disciplinaId: "mat", nome: "Regra de três simples e composta" },
    { id: "frac", disciplinaId: "mat", nome: "Frações e números decimais" },
    { id: "seg", disciplinaId: "inf", nome: "Segurança da informação: vírus, backup e senhas" },
    { id: "plan", disciplinaId: "inf", nome: "Editores de texto e planilhas" },
  ];
  const { questoes } = extrairQuestoes(ler("prova-a.txt"));
  const texto = (i: number) => `${questoes[i].enunciado} ${questoes[i].alternativas.map((a) => a.texto).join(" ")}`;

  it("casa seções com disciplinas, mesmo com nomes diferentes", () => {
    expect(casarDisciplina("PORTUGUÊS", disciplinas)?.id).toBe("pt");
    expect(casarDisciplina("INFORMÁTICA", disciplinas)?.id).toBe("inf");
    expect(casarDisciplina("DIREITO PENAL", disciplinas)).toBeNull();
  });

  it.each([
    [0, "interp"],
    [1, "crase"],
    [2, "conc"],
    [3, "porc"],
    [4, "regra"],
    [5, "frac"],
    [6, "seg"],
    [7, "plan"],
  ])("questão %i → %s", (i, esperado) => {
    const c = classificarQuestao(texto(i), questoes[i].secao, disciplinas, assuntos);
    expect(c.assuntoId).toBe(esperado);
    expect(c.confianca).toBeGreaterThan(0);
  });

  it("deixa sem assunto quando não há indício suficiente", () => {
    const c = classificarQuestao("Assinale a alternativa correta sobre o tema.", "MATEMÁTICA", disciplinas, assuntos);
    expect(c).toEqual({ disciplinaId: "mat", assuntoId: null, confianca: 0 });
  });
});

describe("relevância e seleção das provas", () => {
  const base = { mesmoCargo: false, mesmoOrgao: false, mesmaArea: false, bancaChave: null, ano: 2024 };
  it("segue a ordem de prioridade do comando mestre", () => {
    expect(calcularRelevancia({ ...base, id: "1", mesmoCargo: true, mesmoOrgao: true }, "fgv")).toBe(5);
    expect(calcularRelevancia({ ...base, id: "2", mesmoCargo: true }, "fgv")).toBe(4);
    expect(calcularRelevancia({ ...base, id: "3", bancaChave: "fgv", mesmaArea: true }, "fgv")).toBe(3);
    expect(calcularRelevancia({ ...base, id: "4", bancaChave: "fgv" }, "fgv")).toBe(2);
    expect(calcularRelevancia({ ...base, id: "5" }, "fgv")).toBe(1);
  });

  it("sem provas: avisa que usará só o edital", () => {
    expect(selecionarProvas([], "fgv").avisos[0]).toMatch(/Nenhuma prova/);
  });

  it("menos de 10: informa amostra insuficiente", () => {
    const r = selecionarProvas([{ ...base, id: "a", relevancia: 5, bancaNome: "FGV", bancaChave: "fgv" }], "fgv");
    expect(r.avisos.join(" ")).toMatch(/1 prova\(s\), abaixo da meta de 10/);
    expect(r.misturaBancas).toBe(false);
  });

  it("bancas diferentes: identifica a mistura", () => {
    const r = selecionarProvas(
      [
        { ...base, id: "a", relevancia: 5, bancaNome: "FGV", bancaChave: "fgv" },
        { ...base, id: "b", relevancia: 3, bancaNome: "Cebraspe", bancaChave: "cebraspe" },
      ],
      "fgv",
    );
    expect(r.misturaBancas).toBe(true);
    expect(r.avisos.join(" ")).toMatch(/mistura bancas diferentes \(FGV, Cebraspe\)\. 1 prova/);
  });

  it("mais de 10: usa as 10 mais relevantes e recentes", () => {
    const muitas = Array.from({ length: 13 }, (_, i) => ({ ...base, id: `p${i}`, relevancia: i < 3 ? 1 : 4, ano: 2010 + i, bancaNome: "FGV", bancaChave: "fgv" }));
    const r = selecionarProvas(muitas, "fgv");
    expect(r.selecionadas).toHaveLength(10);
    expect(r.selecionadas).not.toContain("p0");
    expect(r.selecionadas[0]).toBe("p12");
  });
});

describe("extração: proteção contra falsos inícios", () => {
  it("em prova de alternativas, linha que começa com número dentro do enunciado não vira questão", () => {
    const t = "1. Leia a lista:\n2 Pessoas chegaram cedo.\n(A) um\n(B) dois\n2. Outra questão aqui completa\n(A) x\n(B) y\n(C) z";
    const r = extrairQuestoes(t);
    expect(r.questoes.map((q) => q.numero)).toEqual([1, 2]);
    expect(r.questoes[0].enunciado).toContain("2 Pessoas chegaram cedo");
  });
});
