import { describe, expect, it } from "vitest";
import { ehPdf, extrairLinks, fonteOficial, paginaDoConcurso } from "@/lib/busca/oficiais";
import { filtrarArquivos, mencionaOrgao, pedidoDescoberta, validarDescoberta, type ArquivoAchado } from "@/lib/provas/descobrir";
import { chaveCargo, juntarCargos, validarCargos } from "@/lib/provas/cargos";
import { consultasDoHistorico, validarHistorico } from "@/lib/provas/historico";
import { DOMINIOS_BANCAS } from "@/lib/busca/consultas";
import { montarQuestoes, pedidoApoios, validarApoios, validarClassificacao } from "@/lib/provas/estrutura-ia";
import { extrairQuestoes, linhasDaProva } from "@/lib/provas/extrair-questoes";
import { escolherGabarito, lerGabarito, lerGabaritos } from "@/lib/provas/gabarito";

const validarEstrutura = (d: unknown) => {
  const [a, c] = [validarApoios(d), validarClassificacao(d)];
  return a && c ? { ...a, ...c } : null;
};
const alternativas = (p = "") => ["A", "B", "C", "D", "E"].map((l) => `(${l}) ${p}opção ${l};`).join("\n");

// Mesmos formatos dos PDFs reais das bancas, com texto inventado
const PROVA_NUMERO_SOZINHO = [
  "ÓRGÃO EXEMPLO 2014\nTIPO 1 – BRANCA\nInformações Gerais\n1. Você receberá do fiscal:\na) uma folha;\nb) um caderno.\n2. Verifique o caderno.\n3. As questões são numeradas.\n4. Ao receber:\na) confira;\nb) leia;\nc) marque;\nd) assine.",
  `Órgão Exemplo 2014 Projetos – Página 3\nLíngua Portuguesa\nA CIDADE\nEra uma vez uma cidade pequena,\ncom uma praça.\n1\nO texto fala de:\n${alternativas("t")}\n2\nA palavra “praça” indica, no texto:\n${alternativas("u")}`,
  `Órgão Exemplo 2014 Projetos – Página 4\nMatemática\n3\nQuanto é 2 + 2?\n${alternativas("v")}\n4\nA probabilidade é de:\n(A)\n(B)\n(C)\n(D)\n(E)\n5\nObserve a charge a seguir e responda:\n${alternativas("x")}`,
  `Órgão Exemplo 2014 Projetos – Página 5\nConhecimentos específicos\n6\nSobre o cheque, é correto afirmar:\n${alternativas("z")}\nRealização`,
].join("\n\n");

const ITENS = [
  "BANCA – ÓRGÃO – Aplicação: 2018\nCONHECIMENTOS ESPECÍFICOS\nJulgue os itens a seguir, sobre redes.\n51 O roteador liga redes diferentes.\n52 “Firewall” é um antivírus.\n53 O protocolo HTTP usa a porta 80 por padrão.",
  "BANCA – ÓRGÃO – Aplicação: 2018\n54 O IP tem 32 bits na versão 4.\n55 A versão 6 tem 128 bits.\nEspaço livre",
].join("\n\n");

describe("cadernos no formato real das bancas", () => {
  it("lê questões com o número sozinho na linha, sem confundir as instruções da capa", () => {
    const { questoes, avisos } = extrairQuestoes(PROVA_NUMERO_SOZINHO);
    expect(questoes.map((q) => q.numero)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(avisos).toEqual([]);
    expect(questoes.map((q) => q.secao)).toEqual(["Língua Portuguesa", "Língua Portuguesa", "Matemática", "Matemática", "Matemática", "Conhecimentos específicos"]);
    expect(questoes[1].alternativas[4].texto).toBe("uopção E;"); // sem o cabeçalho da página seguinte
    expect(questoes[5].alternativas[4].texto).toBe("zopção E;");
  });

  it("lê caderno que começa na questão 51 e item que abre com aspas", () => {
    const { questoes, avisos } = extrairQuestoes(ITENS);
    expect(questoes.map((q) => q.numero)).toEqual([51, 52, 53, 54, 55]);
    expect(avisos).toEqual([]);
    expect(questoes[4].enunciado).toBe("A versão 6 tem 128 bits.");
  });

  it("descarta a questão que pode ter engolido a seguinte", () => {
    const t = `1. Primeira pergunta aqui?\n${alternativas()}\n2. Segunda pergunta aqui?\n${alternativas()}\nterceira sem número?\n4. Quarta pergunta aqui?\n${alternativas()}`;
    const r = extrairQuestoes(t);
    expect(r.questoes.map((q) => q.numero)).toEqual([1, 4]);
    expect(r.avisos[0]).toMatch(/^2 questão/);
  });
});

describe("gabaritos com várias provas no mesmo arquivo", () => {
  const texto = [
    "GABARITO DEFINITIVO", "Analista 1 – Tipo 1", "1 2 3 4 5", "A B C D E", "6 7 8", "A * C", "(*) Questão anulada",
    "Analista 1 – Tipo 2", "1 2 3 4 5", "E D C B A", "6 7 8", "B B B",
  ].join("\n");
  const numeros = [1, 2, 3, 4, 5, 6, 7, 8];

  it("separa os gabaritos e não mistura as respostas", () => {
    const v = lerGabaritos(texto);
    expect(v).toHaveLength(2);
    expect([...v[0].respostas.values()].join("")).toBe("ABCDEAANULADAC");
    expect([...v[1].respostas.values()].join("")).toBe("EDCBABBB");
    expect(lerGabarito(texto).size).toBe(0);
  });

  it("escolhe pelo tipo da capa e, na dúvida, não escolhe", () => {
    const v = lerGabaritos(texto);
    expect(escolherGabarito(v, { numeros, capa: "ANALISTA 1\nTIPO 2 – VERDE", cargo: "Analista 1" })?.get(1)).toBe("E");
    expect(escolherGabarito(v, { numeros, capa: "ANALISTA 1", cargo: "Analista 1" })).toBeNull();
    expect(escolherGabarito(v, { numeros, capa: "ANALISTA 1\nTIPO 3 – AZUL", cargo: "Analista 1" })).toBeNull();
  });

  it("escolhe pelo cargo", () => {
    const v = lerGabaritos("TÉCNICO EM ENFERMAGEM\n1 2 3\nA A A\nTÉCNICO EM CONTABILIDADE\n1 2 3\nB B B");
    expect(escolherGabarito(v, { numeros: [1, 2, 3], capa: "", cargo: "Técnico em Contabilidade" })?.get(1)).toBe("B");
    expect(escolherGabarito(v, { numeros: [1, 2, 3], capa: "", cargo: "Médico" })).toBeNull();
  });

  it("ignora posições completadas com zero e recusa gabarito que não cobre a prova", () => {
    const v = lerGabaritos("Aplicação: 2/12/2018\n51 52 53 0 0\nC E X 0 0\n0 0 0 0 0\n0 0 0 0 0");
    expect(Object.fromEntries(v[0].respostas)).toEqual({ 51: "C", 52: "E", 53: "ANULADA" });
    expect(escolherGabarito(v, { numeros: [51, 52, 53], capa: "" })?.size).toBe(3);
    expect(escolherGabarito(v, { numeros: [1, 2, 3], capa: "" })).toBeNull();
  });

  it("lê uma coluna por tipo de prova", () => {
    const v = lerGabaritos("QUESTÃO T1 T2\n1 A B\n2 C D\n3 E A\n4 B B\n5 C A");
    expect(v.map((x) => [x.rotulo, x.respostas.get(2)])).toEqual([["Tipo 1", "C"], ["Tipo 2", "D"]]);
  });
});

describe("montagem das questões com a organização da IA", () => {
  const linhas = linhasDaProva(PROVA_NUMERO_SOZINHO);
  const de = linhas.indexOf("A CIDADE");
  const classificacao = [1, 2, 3, 4, 5, 6].map((numero) => ({ numero, disciplina: "D", assunto: "A", completa: true }));

  it("junta o texto de apoio copiado do PDF e tira o que não dá para responder", () => {
    const e = validarEstrutura({ textos_apoio: [{ linha_inicio: de, linha_fim: de + 2, questao_inicio: 1, questao_fim: 2 }], classificacao })!;
    const r = montarQuestoes(PROVA_NUMERO_SOZINHO, e);
    expect(r.questoes.map((q) => q.numero)).toEqual([1, 2, 3, 6]); // 4 sem alternativas legíveis, 5 depende de charge
    expect(r.incompletas).toBe(2);
    expect(r.questoes[0].enunciado).toBe("A CIDADE\nEra uma vez uma cidade pequena,\ncom uma praça.\n\nO texto fala de:");
    expect(r.questoes[2].enunciado).toBe("Quanto é 2 + 2?");
  });

  it("sem o texto de apoio, as questões sobre o texto ficam de fora", () => {
    const r = montarQuestoes(PROVA_NUMERO_SOZINHO, validarEstrutura({ textos_apoio: [], classificacao })!);
    expect(r.questoes.map((q) => q.numero)).toEqual([3, 6]);
  });

  it("completa o trecho quando a IA para no título do texto", () => {
    const e = validarEstrutura({ textos_apoio: [{ linha_inicio: de, linha_fim: de, questao_inicio: 1, questao_fim: 2 }], classificacao })!;
    expect(montarQuestoes(PROVA_NUMERO_SOZINHO, e).questoes[0].enunciado).toBe("A CIDADE\nEra uma vez uma cidade pequena,\ncom uma praça.\n\nO texto fala de:");
  });

  it("corta o trecho que entra na própria questão e ignora o que engoliria outra", () => {
    const montar = (questao_inicio: number) =>
      montarQuestoes(PROVA_NUMERO_SOZINHO, validarEstrutura({ textos_apoio: [{ linha_inicio: de, linha_fim: de + 12, questao_inicio, questao_fim: 2 }], classificacao })!).questoes;
    expect(montar(1).map((q) => q.numero)).toEqual([1, 2, 3, 6]);
    expect(montar(1)[0].enunciado).toBe("A CIDADE\nEra uma vez uma cidade pequena,\ncom uma praça.\n\nO texto fala de:");
    expect(montar(2).map((q) => q.numero)).toEqual([3, 6]);
  });

  it("resposta conferida pode voltar do cache; formato errado é recusado", () => {
    const e = validarEstrutura({ textos_apoio: [{ linha_inicio: 1, linha_fim: 2, questao_inicio: 1, questao_fim: 2 }], classificacao })!;
    expect(validarEstrutura(JSON.parse(JSON.stringify(e)))).toEqual(e);
    expect(validarEstrutura({ textos_apoio: [] })).toBeNull();
  });
});

describe("páginas oficiais das bancas", () => {
  it("só aceita bancas e órgãos públicos", () => {
    expect(fonteOficial("https://conhecimento.fgv.br/x.pdf")).toBe(true);
    expect(fonteOficial("https://www.tre-sp.jus.br/x")).toBe(true);
    expect(fonteOficial("https://fgv.br.malicioso.com/x.pdf")).toBe(false);
    expect(fonteOficial("https://arquivos.qconcursos.com/x.pdf")).toBe(false);
    expect(fonteOficial("file:///etc/passwd")).toBe(false);
  });

  it("chega à página do concurso a partir do resultado da busca", () => {
    expect(paginaDoConcurso("https://www.cebraspe.org.br/concursos/ORGAO_18")).toBe("https://cdn.cebraspe.org.br/concursos/ORGAO_18/");
    expect(paginaDoConcurso("https://cdn.cebraspe.org.br/concursos/ORGAO_18/arquivos/ED_1.PDF")).toBe("https://cdn.cebraspe.org.br/concursos/ORGAO_18/");
    expect(paginaDoConcurso("https://conhecimento.fgv.br/concursos/orgao#x")).toBe("https://conhecimento.fgv.br/concursos/orgao");
    expect(paginaDoConcurso("https://conhecimento.fgv.br/a/prova.pdf")).toBeNull();
    expect(ehPdf("https://x.gov.br/A.PDF?v=1")).toBe(true);
  });

  it("lê os links com o título que vem antes", () => {
    const html = `<title>Órg&atilde;o &#8211; Concurso</title><script>var a='<a href="z.pdf">z</a>'</script><h3>Prova Objetiva</h3><p>Analista 1</p>
      <a href="/arq/tipo1.pdf">Tipo&nbsp;1</a> | <a href='tipo2.pdf'><b>Tipo 2</b></a> <a href="javascript:void(0)">x</a> <a href="/arq/tipo1.pdf">de novo</a>`;
    const r = extrairLinks(html, "https://conhecimento.fgv.br/concursos/orgao");
    expect(r.titulo).toBe("Órgão – Concurso");
    expect(r.links).toEqual([
      { url: "https://conhecimento.fgv.br/arq/tipo1.pdf", rotulo: "Tipo 1", contexto: "Prova Objetiva Analista 1" },
      { url: "https://conhecimento.fgv.br/concursos/tipo2.pdf", rotulo: "Tipo 2", contexto: "Prova Objetiva Analista 1" },
    ]);
  });
});

describe("descoberta das provas", () => {
  const arq = (rotulo: string, arquivo: string, contexto = ""): ArquivoAchado => ({ rotulo, contexto, pagina: "Órgão 2018", url: `https://cdn.cebraspe.org.br/concursos/ORGAO_18/arquivos/${arquivo}` });
  const arquivos = filtrarArquivos([
    arq("Edital nº 1 - Abertura", "ED_1.pdf"),
    arq("Edital nº 6 - Resultado final", "ED_6.pdf"),
    arq("GABARITO DEFINITIVO - CARGO 2", "GAB_2.pdf"),
    arq("PROVA OBJETIVA - CARGO 2: ANALISTA 1", "PROVA_2.pdf"),
    arq("PROVA DISCURSIVA - CARGO 1", "DISC.pdf"),
    arq("PROVA OBJETIVA - CARGO 2: ANALISTA 1", "PROVA_2.pdf"),
  ]);
  const noticias = [{ titulo: "Concurso Órgão 2024 aplicou provas", trecho: "Banca Cesgranrio", url: "https://exemplo.com/n" }];
  const p = { nome: "ORG", cargo: null, arquivos, noticias, anoAtual: 2026 };
  const prova = { ano: 2018, banca: "Cebraspe", cargo: "Analista 1", cargo_padrao: "Analista", parte: "", mesmo_cargo_pedido: false, caderno: 2, gabarito_definitivo: 1, gabarito_preliminar: -1, edital: 0 };
  const resposta = (x: object) => ({ orgao: "Órgão Exemplo", outros_nomes: ["ORG"], ultimo_ano: 2024, ultimo_banca: "Cesgranrio", ultimo_noticia: 0, provas: [prova], ...x });

  it("filtra resultados, discursivas e repetidos", () => {
    expect(arquivos.map((a) => a.url.split("/").pop())).toEqual(["ED_1.pdf", "GAB_2.pdf", "PROVA_2.pdf"]);
    expect(pedidoDescoberta(p)).toContain("2 | Órgão 2018 |  | PROVA OBJETIVA - CARGO 2: ANALISTA 1 | PROVA_2.pdf");
  });

  it("transforma os números em endereços que já existiam na lista", () => {
    const d = validarDescoberta(resposta({}), p)!;
    expect(d.grupos).toHaveLength(1);
    expect(d.grupos[0]).toMatchObject({ cargo: "Analista", edital: arquivos[0].url });
    expect(d.grupos[0].provas[0]).toMatchObject({ ano: 2018, caderno: arquivos[2].url, gabaritoDefinitivo: arquivos[1].url, gabaritoPreliminar: null });
    expect(d.ultimo).toEqual({ ano: 2024, banca: "Cesgranrio", link: "https://exemplo.com/n" });
  });

  it("descarta número inexistente, gabarito no lugar do caderno e ano sem confirmação", () => {
    const d = validarDescoberta(resposta({ ultimo_ano: 2025, provas: [{ ...prova, caderno: 99 }, { ...prova, caderno: 1 }, { ...prova, gabarito_definitivo: 0 }] }), p)!;
    expect(d.grupos.flatMap((g) => g.provas)).toHaveLength(1);
    expect(d.grupos[0].provas[0].gabaritoDefinitivo).toBeNull();
    expect(d.ultimo?.ano).toBe(2018);
    expect(validarDescoberta({ provas: "x" }, p)).toBeNull();
  });

  it("junta num grupo só o cargo pedido, mesmo com nomes diferentes", () => {
    const d = validarDescoberta(resposta({ provas: [{ ...prova, mesmo_cargo_pedido: true }] }), { ...p, cargo: "Analista Bancário" })!;
    expect(d.grupos.map((g) => g.cargo)).toEqual(["Analista Bancário"]);
  });

  it("cargo citado em notícia só entra se estiver escrito nela", () => {
    const d = validarDescoberta(resposta({ provas: [], edital_recente: 0, cargos_noticias: [
      { cargo: "Órgão", nivel: "medio", noticia: 0 }, { cargo: "Cargo Inventado", nivel: "superior", noticia: 0 }, { cargo: "Órgão", nivel: "medio", noticia: 9 },
    ] }), p)!;
    expect(d.grupos).toEqual([{ cargo: "Órgão", nivel: "medio", nivelConfirmado: false, edital: null, provas: [] }]);
    expect(d.edital).toBe(arquivos[0].url);
    expect(validarDescoberta(resposta({ edital_recente: 2 }), p)!.edital).toBe(arquivos[0].url); // caderno não é edital
  });

  it("confere se o arquivo é do órgão", () => {
    expect(mencionaOrgao("BANCO DO NORDESTE Concurso 2014", ["BNB", "Banco do Nordeste"])).toBe(true);
    expect(mencionaOrgao("PREFEITURA DE OUTRA CIDADE", ["BNB", "Banco do Nordeste"])).toBe(false);
    expect(mencionaOrgao("PREFEITURA MUNICIPAL DE CIDADE EXEMPLO", ["Prefeitura de Cidade Exemplo - PE"])).toBe(true);
    expect(mencionaOrgao("PREFEITURA MUNICIPAL DE CIDADE NOVA", ["Prefeitura de Cidade Exemplo"])).toBe(false);
  });
});

describe("cargos do edital", () => {
  const texto = "2.1 NÍVEL SUPERIOR\nCARGO 1: ANALISTA DE SISTEMAS\nREQUISITO: diploma de graduação de nível superior\nCARGO 2: ANALISTA BANCÁRIO 1\nREQUISITO: certificado de conclusão de\ncurso de ensino médio";
  const lidos = validarCargos({ cargos_do_edital: [
    { nome: "Analista de Sistemas", nivel: "superior", trecho: "diploma de graduação de nível superior" },
    { nome: "Analista Bancário 1", nivel: "medio", trecho: "conclusão de curso de ensino médio" },
    { nome: "Analista Bancário 1", nivel: "superior", trecho: "nível superior" },
    { nome: "Advogado", nivel: "superior", trecho: "nível superior" },
  ] }, texto)!;

  it("descarta cargo que não está no edital e repetido", () => {
    expect(lidos.cargos_do_edital.map((c) => [c.nome, c.nivel])).toEqual([["Analista de Sistemas", "superior"], ["Analista Bancário 1", "medio"]]);
    expect(validarCargos(JSON.parse(JSON.stringify(lidos)), texto)).toEqual(lidos); // volta igual do cache
    expect(validarCargos({}, texto)).toBeNull();
  });

  it("nível sem trecho que o comprove fica como não informado", () => {
    const r = validarCargos({ cargos_do_edital: [{ nome: "Analista de Sistemas", nivel: "medio", trecho: "nível superior" }] }, texto)!;
    expect(r.cargos_do_edital[0].nivel).toBeNull();
  });

  it("junta com os cargos que têm prova, e o edital corrige o nível", () => {
    const prova = { nome: "x", ano: 2018, banca: null, cargo: "Analista Bancário", caderno: "https://a.gov.br/p.pdf", gabaritoDefinitivo: null, gabaritoPreliminar: null };
    const g = juntarCargos([{ cargo: "Analista Bancário", nivel: "superior", nivelConfirmado: false, edital: null, provas: [prova] }], lidos.cargos_do_edital, "https://a.gov.br/e.pdf");
    expect(g.map((x) => [x.cargo, x.nivel, x.nivelConfirmado, x.provas.length])).toEqual([["Analista Bancário", "medio", true, 1], ["Analista de Sistemas", "superior", true, 0]]);
    expect(g[0].edital).toBe("https://a.gov.br/e.pdf");
    expect(chaveCargo("CARGO 2: ANALISTA BANCÁRIO 1")).toBe("analista bancario");
  });
});

describe("concursos passados do órgão", () => {
  const noticias = [{ titulo: "Concurso ORG: provas de 2024", trecho: "A Cesgranrio aplicou. O anterior, de 2018, foi do Cebraspe." }, { titulo: "Outro órgão 2021", trecho: "Banca FGV" }];
  const site = (d: string) => DOMINIOS_BANCAS.indexOf(d);
  const h = validarHistorico({ nome_orgao: "Órgão Exemplo", outros_nomes: ["ORG"], concursos_passados: [
    { ano: 2014, banca: "FGV", site: site("fgv.br") }, { ano: 2024, banca: "Cesgranrio", site: site("cesgranrio.org.br") },
    { ano: 2018, banca: "Cebraspe", site: 999 }, { ano: 2021, banca: "FGV", site: -1 }, { ano: 2030, banca: "FGV", site: 1 },
  ] }, { nome: "ORG", noticias, anoAtual: 2026 })!;

  it("só confirma ano e banca citados numa notícia do próprio órgão", () => {
    expect(h.concursos.map((c) => [c.ano, c.dominio, c.confirmado])).toEqual([[2024, "cesgranrio.org.br", true], [2021, null, false], [2018, null, true], [2014, "fgv.br", false]]);
    expect(validarHistorico({}, { nome: "ORG", noticias, anoAtual: 2026 })).toBeNull();
  });

  it("procura cada concurso no site da banca dele, pelo nome por extenso", () => {
    const c = consultasDoHistorico(h, null);
    expect(c.map((x) => x.dominios.length)).toEqual([1, 1, DOMINIOS_BANCAS.length]);
    expect(c[1]).toEqual({ texto: "Órgão Exemplo concurso público 2014 prova objetiva gabarito definitivo", dominios: ["fgv.br"] });
    expect(consultasDoHistorico({ ...h, concursos: [] }, "Analista")[0].texto).toContain("Órgão Exemplo Analista");
  });

  it("o último concurso é o confirmado, mesmo sem arquivo dele", () => {
    const d = validarDescoberta({ provas: [] }, { nome: "ORG", cargo: null, arquivos: [], noticias: [], anoAtual: 2026, historico: h })!;
    expect(d.ultimo).toEqual({ ano: 2024, banca: "Cesgranrio", link: null });
    expect(d.passados.map((x) => x.ano)).toEqual([2024, 2018]);
  });
});

describe("itens de certo ou errado: comando e texto de leitura", () => {
  const prova = [
    "Texto 1A1-I", "O sistema lê as compras feitas na internet e,", "em seguida, avalia cada uma delas com cuidado", "para achar padrões que indiquem uma fraude.", "Jornal, 2018 (com adaptações).",
    "Acerca das ideias do texto 1A1-I, julgue os itens seguintes.", "1 As máquinas recebem dados de compras.", "2 O sistema avalia compras reais (R.2).",
    "Julgue o próximo item, relativo aos aspectos", "linguísticos do texto 1A1-I.", "3 A vírgula após “seguida” é obrigatória.",
    "Julgue os próximos itens, a respeito de juros.", "4 Um capital de R$ 10 mil rende juros simples de forma linear.", "5 O menor valor de x + 9x !6 é 3.",
    "Carlos fez um plano de previdência no banco.", "Com relação a essa situação hipotética, julgue o item a seguir.", "6 Carlos pode resgatar o valor aplicado.", "7 O total aplicado é expresso por .",
  ].join("\n");
  const classificacao = [1, 2, 3, 4, 5, 6, 7].map((numero) => ({ numero, disciplina: "D", assunto: "A", completa: true }));
  const montar = (textos_apoio: object[]) => montarQuestoes(prova, validarEstrutura({ textos_apoio, classificacao })!);
  const carlos = { linha_inicio: 14, linha_fim: 14, questao_inicio: 6, questao_fim: 7 };

  it("o texto com nome e o comando vêm do código, em todos os grupos que citam o texto", () => {
    const q = montar([carlos]).questoes;
    expect(q.map((x) => x.numero)).toEqual([1, 2, 3, 4, 6]); // 5 e 7: o PDF perdeu o sinal e a fórmula
    expect(q[2].enunciado).toMatch(/^Texto 1A1-I\nO sistema lê[\s\S]+adaptações\)\.\n\nJulgue o próximo item, relativo aos aspectos\nlinguísticos do texto 1A1-I\.\n\nA vírgula após/);
    expect(q[3].enunciado).toBe("Julgue os próximos itens, a respeito de juros.\n\nUm capital de R$ 10 mil rende juros simples de forma linear.");
    expect(q[4].enunciado).toBe("Carlos fez um plano de previdência no banco.\n\nCom relação a essa situação hipotética, julgue o item a seguir.\n\nCarlos pode resgatar o valor aplicado.");
  });

  it("sem a situação, ficam de fora o item dela e o anterior, que a engoliu", () => {
    const r = montar([]);
    expect(r.questoes.map((x) => x.numero)).toEqual([1, 2, 3, 4]);
    expect(r.semBase).toEqual([5, 6, 7]);
    expect(pedidoApoios(prova, r.semBase)).toContain("comandos das linhas 15 falam");
    expect(pedidoApoios(prova, r.semBase)).toContain("As questões 5, 6, 7 citam");
  });
});
