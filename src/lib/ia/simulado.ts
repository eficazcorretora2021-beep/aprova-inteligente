import type { ProvedorIA } from "./tipos";
import { extrairQuestoes } from "@/lib/provas/extrair-questoes";
import { extrairConteudoProgramatico } from "@/lib/edital/conteudo-programatico";
import { detectarDataProva } from "@/lib/edital/data-prova";

/**
 * Provedor SIMULADO, só para testes automatizados (sem custo e sem rede).
 * Só pode ser ligado com banco local (ver config.ts); nunca em produção.
 * Todo texto gerado começa com "[SIMULADO]" para não ser confundido com conteúdo real.
 */
// Contador do processo: cada pedido traz questões novas (como uma IA real faria)
let n = 0;

export function criarIaSimulada(): ProvedorIA {
  return {
    nome: "simulado",
    modelo: "simulado-1",
    custoPorMilhao: { entrada: 0, saida: 0 },
    async gerarJSON({ usuario, schema }) {
      const props = (schema as { properties?: Record<string, unknown> }).properties ?? {};
      let dados: unknown;
      if ("questoes" in props) {
        const qtd = Number(usuario.match(/Crie (\d+) questões/)?.[1] ?? 10);
        const ce = usuario.includes("CERTO ou ERRADO");
        const assunto = usuario.match(/Assunto: ([^\n.]+)/)?.[1] ?? "assunto";
        dados = {
          questoes: Array.from({ length: qtd }, () => {
            n++;
            return ce
              ? { enunciado: `[SIMULADO] Afirmação ${n} sobre ${assunto} para julgar.`, alternativas: [], gabarito: n % 2 ? "C" : "E", resolucao: "[SIMULADO] Resolução.", dificuldade: 3 }
              : {
                  enunciado: `[SIMULADO] Questão ${n} sobre ${assunto}: qual alternativa está correta?`,
                  alternativas: ["A", "B", "C", "D", "E"].map((l) => ({ letra: l, texto: `Opção ${l} da questão ${n}` })),
                  gabarito: "A",
                  resolucao: "[SIMULADO] A alternativa A é a correta neste teste.",
                  dificuldade: 3,
                };
          }),
        };
      } else if ("cargos_encontrados" in props) {
        // Leitura de edital: devolve o que as regras acham no próprio texto (assim passa na conferência)
        const texto = usuario.split("\n<<<\n")[1]?.replace(/\n>>>$/, "") ?? "";
        const cargo = usuario.match(/^Cargo escolhido pela pessoa: "(.*)"\.$/m)?.[1] ?? "";
        const primeira = texto.split("\n").find((l) => l.trim().length > 3)?.trim() ?? "";
        const conteudo = extrairConteudoProgramatico(texto);
        const data = detectarDataProva(texto);
        dados = {
          cargo_no_edital: texto.toLowerCase().includes(cargo.toLowerCase()) && cargo ? cargo : primeira,
          cargos_encontrados: [],
          disciplinas: conteudo.disciplinas.map((d) => ({ nome: d.nome, qtd_questoes: d.qtdQuestoes ?? 0, peso: d.peso ?? 0, assuntos: d.assuntos })),
          data_prova: data.confianca === "alta" || data.confianca === "media" ? (data.data ?? "") : "",
          trecho_data: data.confianca === "alta" || data.confianca === "media" ? (data.trecho ?? "") : "",
          banca: "",
        };
      } else if ("textos_apoio" in props) {
        dados = { textos_apoio: [] };
      } else if ("classificacao" in props) {
        const linhas = (usuario.split("PROVA (linha: texto):\n")[1] ?? "").split("\n").map((l) => l.replace(/^\d+: /, ""));
        dados = {
          classificacao: extrairQuestoes(linhas.join("\n")).questoes.map((q) => ({ numero: q.numero, disciplina: q.secao ?? "Conhecimentos Gerais", assunto: "Assunto de teste", completa: true })),
        };
      } else if ("concursos_passados" in props) {
        dados = { nome_orgao: usuario.match(/Concurso pedido: "([^"]+)"/)?.[1] ?? "", outros_nomes: [], concursos_passados: [{ ano: 2025, banca: "AOCP", site: -1 }, { ano: 2019, banca: "Banca Exemplo", site: -1 }] };
      } else if ("cargos_do_edital" in props) {
        dados = {
          cargos_do_edital: [...usuario.matchAll(/^Cargo: (.+?)\. Requisito: (ensino (médio|superior|fundamental)[^.\n]*)/gm)].map((m) => ({
            nome: m[1], nivel: m[3] === "médio" ? "medio" : m[3], trecho: m[2],
          })),
        };
      } else if ("ultimo_noticia" in props) {
        const arquivos = [...usuario.matchAll(/^(\d+) \| .*? \| .*? \| (.*?) \| .*\.pdf$/gm)].map((m) => ({ n: Number(m[1]), rotulo: m[2] }));
        const gab = (tipo: string, cargo: string) => arquivos.find((a) => a.rotulo.startsWith(`Gabarito ${tipo}`) && a.rotulo.endsWith(cargo))?.n ?? -1;
        dados = {
          orgao: "Prefeitura de Cidade Exemplo", outros_nomes: [], ultimo_ano: 2025, ultimo_banca: "", ultimo_noticia: 0, cargos_noticias: [],
          edital_recente: arquivos.find((a) => a.rotulo.startsWith("Edital de abertura"))?.n ?? -1,
          provas: arquivos.filter((a) => a.rotulo.startsWith("Prova objetiva")).map((a) => {
            const cargo = a.rotulo.split(" - ")[1];
            return {
              ano: 2025, banca: "AOCP", cargo, cargo_padrao: cargo, nivel: "nao_informado", parte: "", mesmo_cargo_pedido: usuario.includes(`Cargo pedido: "${cargo}"`),
              caderno: a.n, gabarito_definitivo: gab("definitivo", cargo), gabarito_preliminar: gab("preliminar", cargo), edital: -1,
            };
          }),
        };
      } else if ("tipo_erro" in props) {
        dados = {
          tipo_erro: "conceito",
          explicacao_simples: "[SIMULADO] Explicação simples do conteúdo.",
          exemplo: "[SIMULADO] Exemplo prático.",
          passo_a_passo: ["[SIMULADO] Passo 1", "[SIMULADO] Passo 2"],
          por_que_errada: "[SIMULADO] Por que a resposta escolhida está errada.",
          por_que_correta: "[SIMULADO] Por que o gabarito está certo.",
        };
      } else if ("conceito_central" in props) {
        dados = {
          titulo: "[SIMULADO] Mapa mental",
          conceito_central: "[SIMULADO] Conceito central",
          ramos: [
            { titulo: "Regras", tipo: "regra", itens: ["[SIMULADO] Regra 1", "[SIMULADO] Regra 2"] },
            { titulo: "Exceções", tipo: "excecao", itens: ["[SIMULADO] Exceção"] },
            { titulo: "Exemplos", tipo: "exemplo", itens: ["[SIMULADO] Exemplo"] },
            { titulo: "Erros comuns", tipo: "erro_comum", itens: ["[SIMULADO] Erro que você cometeu"] },
          ],
          relacoes: [{ de: "Regras", para: "Exceções", descricao: "[SIMULADO] a exceção quebra a regra" }],
        };
      } else if ("falas" in props) {
        dados = {
          titulo: "[SIMULADO] Áudio de reforço",
          falas: [
            { quem: "professor", texto: "[SIMULADO] Hoje vamos revisar este assunto." },
            { quem: "aluno", texto: "[SIMULADO] Professor, eu sempre erro essa parte." },
            { quem: "professor", texto: "[SIMULADO] Vamos resolver juntos, passo a passo." },
            { quem: "aluno", texto: "[SIMULADO] Agora entendi!" },
          ],
        };
      } else {
        dados = {
          titulo: "[SIMULADO] Material de estudo",
          explicacao: "[SIMULADO] Explicação do assunto.",
          exemplos: [{ situacao: "[SIMULADO] Situação", resolucao: "[SIMULADO] Resolução" }],
          resumo: ["[SIMULADO] Ponto 1", "[SIMULADO] Ponto 2"],
          erros_comuns: ["[SIMULADO] Erro comum"],
          dicas_prova: ["[SIMULADO] Dica"],
        };
      }
      return { texto: JSON.stringify(dados), tokensEntrada: Math.ceil(usuario.length / 4), tokensSaida: 100 };
    },
  };
}
