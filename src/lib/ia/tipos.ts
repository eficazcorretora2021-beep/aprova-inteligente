export type RespostaIA = { texto: string; tokensEntrada: number | null; tokensSaida: number | null };

export interface ProvedorIA {
  nome: string;
  modelo: string;
  /** Custo estimado por 1M de tokens (entrada, saída) em dólares; 0 no plano gratuito. */
  custoPorMilhao: { entrada: number; saida: number };
  gerarJSON(pedido: { sistema: string; usuario: string; schema: object; maxTokens?: number }): Promise<RespostaIA>;
}

export class IaIndisponivel extends Error {
  constructor(mensagem: string, readonly temporario: boolean) {
    super(mensagem);
    this.name = "IaIndisponivel";
  }
}
