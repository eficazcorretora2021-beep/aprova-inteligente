export type ResultadoBusca = { titulo: string; url: string; trecho: string };

export interface ProvedorBusca {
  nome: string;
  /** Custo estimado por consulta em dólares (tabela pública do provedor), para o painel de consumo. */
  custoPorConsultaUsd: number;
  /** `dominios` restringe a busca a esses sites, quando o provedor permite. */
  buscar(consulta: string, limite: number, dominios?: string[]): Promise<ResultadoBusca[]>;
}

export class BuscaIndisponivel extends Error {
  constructor(mensagem: string, readonly temporario: boolean) {
    super(mensagem);
    this.name = "BuscaIndisponivel";
  }
}
