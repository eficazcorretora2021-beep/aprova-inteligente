import type { ProvedorIA } from "./tipos";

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
      } else if ("tipo_erro" in props) {
        dados = {
          tipo_erro: "conceito",
          explicacao_simples: "[SIMULADO] Explicação simples do conteúdo.",
          exemplo: "[SIMULADO] Exemplo prático.",
          passo_a_passo: ["[SIMULADO] Passo 1", "[SIMULADO] Passo 2"],
          por_que_errada: "[SIMULADO] Por que a resposta escolhida está errada.",
          por_que_correta: "[SIMULADO] Por que o gabarito está certo.",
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
