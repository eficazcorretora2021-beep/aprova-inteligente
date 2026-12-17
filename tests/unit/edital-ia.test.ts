import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { estaNoTexto, indiceDoTexto, montarPedidoLeitura, validarLeituraIA } from "@/lib/edital/ia";
import { normalizarTexto } from "@/lib/edital/texto";

// Trecho do edital real da UFPE (2026), com tabelas quebradas como saem do PDF.
const texto = normalizarTexto(readFileSync("tests/fixtures/editais/edital-ufpe-trecho.txt", "utf8"));

const resposta = (extra: Record<string, unknown> = {}) => ({
  cargo_no_edital: "Assistente em Administração",
  cargos_encontrados: ["Assistente em Administração", "Desenhista de Artes Gráficas"],
  disciplinas: [
    {
      nome: "Português",
      qtd_questoes: 20,
      peso: 0,
      assuntos: [
        { nome: "localize/recupere informação explícita referente ao texto normativo", subassuntos: [] },
        { nome: "infira intenções implícitas e propósitos comunicativos", subassuntos: [] },
      ],
    },
    {
      nome: "Raciocínio Lógico",
      qtd_questoes: 5,
      peso: 0,
      assuntos: [
        { nome: "Múltiplos e divisores", subassuntos: ["mínimo múltiplo comum", "máximo divisor comum"] },
        { nome: "Princípio da casa dos pombos", subassuntos: [] },
        { nome: "Geometria analítica no espaço", subassuntos: [] }, // inventado
      ],
    },
    {
      nome: "Conhecimentos Específicos",
      qtd_questoes: 37, // não existe no edital
      peso: 0,
      assuntos: [
        { nome: "Funções Administrativas", subassuntos: ["planejamento", "estrutura organizacional", "teoria dos jogos"] },
        { nome: "Redação oficial e correspondência", subassuntos: [] },
      ],
    },
    { nome: "Direito Tributário", qtd_questoes: 10, peso: 0, assuntos: [{ nome: "Impostos estaduais sobre herança", subassuntos: [] }] },
  ],
  data_prova: "2027-01-17",
  trecho_data: "17/01/2027 .Aplicação das Provas Objetivas e discursiva para o cargo de Assistente em Administração",
  banca: "",
  ...extra,
});

describe("leitura do edital com IA: conferência no texto do edital", () => {
  it("mantém o que está no edital e descarta o que a IA inventou", () => {
    const r = validarLeituraIA(resposta(), texto)!;
    expect(r.cargoNoEdital).toBe("Assistente em Administração");
    expect(r.disciplinas.map((d) => d.nome)).toEqual(["Português", "Raciocínio Lógico", "Conhecimentos Específicos"]);
    const rl = r.disciplinas[1];
    expect(rl.assuntos.map((a) => a.nome)).toEqual(["Múltiplos e divisores", "Princípio da casa dos pombos"]);
    expect(r.disciplinas[2].assuntos[0].subassuntos).toEqual(["planejamento", "estrutura organizacional"]);
    // Geometria, teoria dos jogos e o assunto de Direito Tributário
    expect(r.descartados).toBe(3);
  });

  it("aceita quantidades de questões que aparecem no edital e deixa em branco as que não aparecem", () => {
    const r = validarLeituraIA(resposta(), texto)!;
    expect(r.disciplinas[0].qtdQuestoes).toBe(20);
    expect(r.disciplinas[1].qtdQuestoes).toBe(5);
    expect(r.disciplinas[2].qtdQuestoes).toBeNull();
  });

  it("aceita a data da prova do cargo quando o trecho está no edital e contém a data", () => {
    expect(validarLeituraIA(resposta(), texto)!.dataProva).toEqual({
      data: "2027-01-17",
      trecho: "17/01/2027 .Aplicação das Provas Objetivas e discursiva para o cargo de Assistente em Administração",
    });
  });

  it("recusa data com trecho inventado ou que não traz a data", () => {
    expect(validarLeituraIA(resposta({ trecho_data: "A prova será em 17 de janeiro de 2027 em Recife" }), texto)!.dataProva).toBeNull();
    expect(validarLeituraIA(resposta({ data_prova: "2027-02-10" }), texto)!.dataProva).toBeNull();
    expect(validarLeituraIA(resposta({ data_prova: "2027-13-40" }), texto)!.dataProva).toBeNull();
  });

  it("não aceita cargo que não aparece no edital", () => {
    expect(validarLeituraIA(resposta({ cargo_no_edital: "Auditor Fiscal" }), texto)!.cargoNoEdital).toBeNull();
  });

  it("recusa resposta fora do formato", () => {
    expect(validarLeituraIA(null, texto)).toBeNull();
    expect(validarLeituraIA({ disciplinas: "x" }, texto)).toBeNull();
  });

  it("confere trechos ignorando acentos, pontuação e quebras de linha", () => {
    const idx = indiceDoTexto(texto);
    expect(estaNoTexto("Regime Juridico Unico dos Servidores (Lei 8.112/1990)", idx)).toBe(true);
    expect(estaNoTexto("Direito Penal Militar", idx)).toBe(false);
  });

  it("o pedido leva o cargo da pessoa e o texto do edital", () => {
    const p = montarPedidoLeitura(texto, "ASSISTENTE ADMINISTRATIVO");
    expect(p).toContain('Cargo escolhido pela pessoa: "ASSISTENTE ADMINISTRATIVO".');
    expect(p).toContain("ASSISTENTE EM ADMINISTRAÇÃO: Funções Administrativas");
  });
});
