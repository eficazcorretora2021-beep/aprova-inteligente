import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { interpretarEdital } from "@/lib/edital/interpretar";
import { detectarDataProva, encontrarDatas } from "@/lib/edital/data-prova";
import { separarAssuntos } from "@/lib/edital/conteudo-programatico";
import { chave, normalizarTexto } from "@/lib/edital/texto";
import { sugerirBanca } from "@/lib/edital/banca";

const ler = (n: string) => readFileSync(`tests/fixtures/editais/${n}`, "utf8");

describe("edital A: numerado, com quadro de provas e data", () => {
  const r = interpretarEdital(ler("edital-a.txt"));

  it("encontra a data da prova e ignora inscrição, pagamento e recurso", () => {
    expect(r.dataProva.data).toBe("2027-04-25");
    expect(r.dataProva.confianca).toBe("alta");
    expect(r.dataProva.trecho).toBe("3.1 A prova objetiva será aplicada na data provável de 25/04/2027, no turno da manhã");
  });

  it("monta as 4 disciplinas na ordem do edital", () => {
    expect(r.disciplinas.map((d) => d.nome)).toEqual([
      "Língua Portuguesa",
      "Matemática",
      "Noções de Informática",
      "Legislação Municipal",
    ]);
  });

  it("separa assuntos e subassuntos pela numeração", () => {
    const pt = r.disciplinas[0];
    expect(pt.assuntos.map((a) => a.nome)).toEqual([
      "Compreensão e interpretação de textos",
      "Ortografia oficial",
      "Acentuação gráfica",
      "Classes de palavras",
      "Concordância verbal e nominal",
      "Regência verbal e nominal",
      "Emprego do sinal indicativo de crase",
      "Pontuação",
    ]);
    expect(pt.assuntos[3].subassuntos).toEqual(["Substantivo e adjetivo", "Verbo: tempos e modos"]);
  });

  it("não quebra assuntos em números de leis nem em '1º grau'", () => {
    const mat = r.disciplinas[1];
    expect(mat.assuntos.at(-1)?.nome).toBe("Equações do 1º grau");
    const leg = r.disciplinas[3];
    expect(leg.assuntos).toHaveLength(2);
    expect(leg.assuntos[1].nome).toContain("Lei nº 1.234/2001");
  });

  it("lê quantidade de questões e peso do quadro de provas", () => {
    expect(r.disciplinas.map((d) => [d.qtdQuestoes, d.peso])).toEqual([
      [15, 2],
      [10, 1],
      [10, 1],
      [5, 1],
    ]);
  });

  it("não inclui conteúdo de outros anexos", () => {
    const todos = r.disciplinas.flatMap((d) => d.assuntos.map((a) => a.nome)).join(" ");
    expect(todos).not.toMatch(/requerer|atribuições/i);
  });

  it("sugere a banca citada no edital", () => {
    expect(r.banca?.sigla).toBe("AOCP");
  });
});

describe("edital B: títulos em linhas, itens com ponto e vírgula, sem data", () => {
  const r = interpretarEdital(ler("edital-b.txt"));

  it("informa que a data da prova não foi encontrada", () => {
    expect(r.dataProva.data).toBeNull();
    expect(r.dataProva.confianca).toBe("nenhuma");
    expect(r.avisos[0]).toMatch(/data da prova não foi encontrada/);
  });

  it("ignora agrupadores (conhecimentos básicos/específicos) e lê as disciplinas", () => {
    expect(r.disciplinas.map((d) => d.nome)).toEqual([
      "Língua Portuguesa",
      "Raciocínio Lógico",
      "Direito Administrativo",
      "Direito Constitucional",
    ]);
  });

  it("separa por ponto e vírgula e, na falta, por ponto final", () => {
    expect(r.disciplinas[0].assuntos).toHaveLength(6);
    expect(r.disciplinas[2].assuntos.map((a) => a.nome)).toEqual([
      "Atos administrativos",
      "Agentes públicos",
      "Poderes administrativos",
      "Licitações e contratos (Lei nº 14.133/2021)",
      "Controle da administração pública",
    ]);
  });

  it("não inventa quantidade de questões ausente e avisa", () => {
    expect(r.disciplinas.every((d) => d.qtdQuestoes === null)).toBe(true);
    expect(r.avisos.join(" ")).toMatch(/quantidade de questões/);
  });

  it("sugere FGV", () => expect(r.banca?.sigla).toBe("FGV"));
});

describe("edital C: duas datas possíveis", () => {
  it("não escolhe sozinho e marca confiança baixa", () => {
    const r = detectarDataProva(normalizarTexto(ler("edital-c.txt")));
    expect(r.confianca).toBe("baixa");
    expect(r.candidatos.map((c) => c.data).sort()).toEqual(["2027-03-14", "2027-03-21"]);
  });
});

describe("casos-limite", () => {
  it("disciplina repetida cujo primeiro bloco não rende assuntos não quebra a leitura", () => {
    // Caso real (edital UFPE): o título aparece antes com um trecho que não vira assunto (ex.: num quadro) e depois com o conteúdo.
    const texto = ler("edital-b.txt").replace(
      "CONHECIMENTOS BÁSICOS\nLÍNGUA PORTUGUESA\n",
      `CONHECIMENTOS BÁSICOS\nRACIOCÍNIO LÓGICO\n${"texto corrido sem itens ".repeat(40)}\nLÍNGUA PORTUGUESA\n`,
    );
    const r = interpretarEdital(texto);
    const rl = r.disciplinas.filter((d) => d.nome === "Raciocínio Lógico");
    expect(rl).toHaveLength(1);
    expect(rl[0].assuntos.length).toBeGreaterThan(0);
  });

  it("texto sem conteúdo programático", () => {
    const r = interpretarEdital("Edital qualquer sem a seção esperada.");
    expect(r.conteudoEncontrado).toBe(false);
    expect(r.disciplinas).toEqual([]);
    expect(r.avisos.join(" ")).toMatch(/manualmente/);
  });

  it("rejeita datas impossíveis", () => {
    expect(encontrarDatas("prova em 31/02/2027 ou 30 de fevereiro de 2027")).toEqual([]);
  });

  it("aceita data por extenso com acento e ordinal", () => {
    expect(encontrarDatas("aplicada em 1º de março de 2027")[0]?.data).toBe("2027-03-01");
  });

  it("chave remove acentos e pontuação", () => {
    expect(chave("  Língua Portuguesa: ")).toBe("lingua portuguesa");
  });

  it("junta palavras hifenizadas no fim da linha", () => {
    expect(normalizarTexto("interpre-\ntação")).toBe("interpretação");
  });

  it("descarta itens vazios e repetidos", () => {
    expect(separarAssuntos("Crase; ; crase; Pontuação.").map((a) => a.nome)).toEqual(["Crase", "Pontuação"]);
  });

  it("não sugere banca com uma única menção", () => {
    expect(sugerirBanca("Organizado pela FCC.")).toBeNull();
  });
});

describe("seção do conteúdo programático", () => {
  it("ignora a menção ao anexo na lista de anexos do começo do edital", () => {
    const texto = [
      "1.10. Os seguintes anexos integram o presente Edital:",
      "Anexo I - REQUISITOS DOS CARGOS",
      "Anexo II - CONTEÚDO PROGRAMÁTICO DAS PROVAS OBJETIVAS ;",
      "Anexo III - MODELO DE DECLARAÇÃO",
      "2. DAS INSCRIÇÕES",
      "A inscrição será feita pela internet e o candidato deverá preencher o formulário eletrônico com todos os seus dados pessoais e escolher o cargo pretendido neste concurso público.",
      "ANEXO I",
      "ASSISTENTE: atribuições do cargo.",
      "ANEXO II",
      "CONTEÚDO PROGRAMÁTICO DAS PROVAS OBJETIVAS",
      "RACIOCÍNIO LÓGICO",
      "Porcentagem; Razão e proporção; Regra de três simples.",
    ].join("\n");
    const r = interpretarEdital(texto);
    expect(r.disciplinas.map((d) => d.nome)).toEqual(["Raciocínio Lógico"]);
  });
});
